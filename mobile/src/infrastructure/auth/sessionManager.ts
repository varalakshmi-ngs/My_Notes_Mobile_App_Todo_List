import { accountDatabaseManager } from '../../database/accountDatabaseManager';
import { createAuthService } from '../../features/auth/services/authService';
import type {
  AuthLogoutOutcome,
  AuthSessionStatus,
  AuthTokenBundle,
  SafeUser,
} from '../../features/auth/types/auth.types';
import { appLogger } from '../../services/logging/logger';
import type { ApiClientResult } from '../../shared/types/api';
import type { ApiClient } from '../api/apiClient';
import type { SecureSessionStorage } from '../storage/secureSessionStorage';

const OFFLINE_MAX_AUTH_MS = 14 * 24 * 60 * 60 * 1000;

export interface SessionSnapshot {
  status: AuthSessionStatus;
  user: SafeUser | null;
  notice: string | null;
  errorRequestId: string | null;
  isOfflineSession?: boolean;
}

type Listener = (snapshot: SessionSnapshot) => void;

function raceWithAbort<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (signal === undefined) {
    return promise;
  }
  if (signal.aborted) {
    return Promise.resolve(null as unknown as T);
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      resolve(null as unknown as T);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      val => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      err => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

export class SessionManager {
  private readonly apiClient: ApiClient;
  private readonly storage: SecureSessionStorage;
  private readonly authApi: ReturnType<typeof createAuthService>;
  private readonly listeners = new Set<Listener>();

  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private sessionEpoch = 0;
  private inflightRefresh: Promise<string | null> | null = null;
  private inflightRefreshEpoch = -1;
  private activeAbortController: AbortController | null = null;

  private snapshot: SessionSnapshot = {
    status: 'bootstrapping',
    user: null,
    notice: null,
    errorRequestId: null,
  };

  constructor(options: {
    apiClient: ApiClient;
    storage: SecureSessionStorage;
  }) {
    this.apiClient = options.apiClient;
    this.storage = options.storage;
    this.authApi = createAuthService(this.apiClient);

    this.apiClient.setAuthHandlers({
      getAccessToken: () => this.accessToken,
      onUnauthorized: (failedToken, signal) =>
        this.handleUnauthorized(failedToken, signal),
    });
  }

  public getSnapshot(): SessionSnapshot {
    return this.snapshot;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private publish(next: SessionSnapshot): void {
    this.snapshot = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  private cancelInFlightAuthWork(): void {
    this.activeAbortController?.abort();
    this.activeAbortController = null;
    this.inflightRefresh = null;
    this.inflightRefreshEpoch = -1;
  }

  public async bootstrap(): Promise<void> {
    this.cancelInFlightAuthWork();
    const myEpoch = ++this.sessionEpoch;
    const controller = new AbortController();
    this.activeAbortController = controller;

    this.publish({
      status: 'bootstrapping',
      user: null,
      notice: null,
      errorRequestId: null,
    });

    const stored = await this.storage.getRefreshSession();
    if (myEpoch !== this.sessionEpoch || controller.signal.aborted) {
      return;
    }

    if (!stored.ok) {
      this.accessToken = null;
      this.refreshToken = null;
      this.publish({
        status: 'unauthenticated',
        user: null,
        notice: stored.message,
        errorRequestId: null,
      });
      return;
    }

    if (stored.value === null) {
      this.accessToken = null;
      this.refreshToken = null;
      this.publish({
        status: 'unauthenticated',
        user: null,
        notice: null,
        errorRequestId: null,
      });
      return;
    }

    if (Date.parse(stored.value.refreshExpiresAt) <= Date.now()) {
      await this.storage.clearRefreshSession();
      if (myEpoch !== this.sessionEpoch) {
        return;
      }
      this.accessToken = null;
      this.refreshToken = null;
      this.publish({
        status: 'unauthenticated',
        user: null,
        notice: 'Your session has expired. Please sign in again.',
        errorRequestId: null,
      });
      return;
    }

    const refreshRes = await this.authApi.refresh(
      stored.value.refreshToken,
      controller.signal,
    );
    if (myEpoch !== this.sessionEpoch || controller.signal.aborted) {
      return;
    }

    if (!refreshRes.ok) {
      if (refreshRes.status === 401 || refreshRes.status === 403) {
        await accountDatabaseManager.closeCurrent();
        await this.storage.clearRefreshSession();
        if (myEpoch !== this.sessionEpoch) {
          return;
        }
        this.accessToken = null;
        this.refreshToken = null;
        this.publish({
          status: 'unauthenticated',
          user: null,
          notice:
            refreshRes.status === 403
              ? refreshRes.message
              : 'Your session is no longer valid. Please sign in again.',
          errorRequestId: refreshRes.requestId ?? null,
        });
        return;
      }

      const cachedUser = stored.value.user;
      const lastVerifiedMs = stored.value.lastOnlineVerifiedAt
        ? Date.parse(stored.value.lastOnlineVerifiedAt)
        : NaN;
      const withinOfflineWindow =
        !Number.isNaN(lastVerifiedMs) &&
        Date.now() - lastVerifiedMs <= OFFLINE_MAX_AUTH_MS &&
        Date.now() >= lastVerifiedMs - 300_000;

      if (cachedUser !== undefined && withinOfflineWindow) {
        try {
          await accountDatabaseManager.openForAccount(cachedUser.id);
          if (myEpoch !== this.sessionEpoch || controller.signal.aborted) {
            return;
          }
          this.accessToken = null;
          this.refreshToken = stored.value.refreshToken;
          appLogger.info({
            event: 'auth.offline_session_restored',
            status: 'success',
          });
          this.publish({
            status: 'authenticated',
            user: cachedUser,
            notice: null,
            errorRequestId: null,
            isOfflineSession: true,
          });
          return;
        } catch (dbErr) {
          appLogger.error({
            event: 'auth.offline_db_unlock_failed',
            error: dbErr,
          });
        }
      }

      this.accessToken = null;
      this.refreshToken = null;
      this.publish({
        status: 'bootstrap_error',
        user: null,
        notice:
          refreshRes.kind === 'timeout'
            ? 'Session verification timed out. Retry or sign in again.'
            : refreshRes.message,
        errorRequestId: refreshRes.requestId ?? null,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const saved = await this.storage.saveRefreshSession({
      refreshToken: refreshRes.data.refreshToken,
      refreshExpiresAt: refreshRes.data.refreshExpiresAt,
      ...(stored.value.user !== undefined ? { user: stored.value.user } : {}),
      lastOnlineVerifiedAt: nowIso,
    });
    if (myEpoch !== this.sessionEpoch || controller.signal.aborted) {
      return;
    }

    if (!saved.ok) {
      this.accessToken = null;
      this.refreshToken = null;
      await this.storage.clearRefreshSession();
      this.publish({
        status: 'unauthenticated',
        user: null,
        notice:
          'Unable to persist updated session securely on this device. Please sign in again.',
        errorRequestId: null,
      });
      return;
    }

    const meRes = await this.authApi.getMe(
      controller.signal,
      refreshRes.data.accessToken,
    );
    if (myEpoch !== this.sessionEpoch || controller.signal.aborted) {
      return;
    }

    if (!meRes.ok) {
      if (meRes.status === 401 || meRes.status === 403) {
        await this.storage.clearRefreshSession();
        if (myEpoch !== this.sessionEpoch) {
          return;
        }
        this.accessToken = null;
        this.refreshToken = null;
        this.publish({
          status: 'unauthenticated',
          user: null,
          notice: meRes.message,
          errorRequestId: meRes.requestId ?? null,
        });
        return;
      }

      this.accessToken = null;
      this.refreshToken = null;
      this.publish({
        status: 'bootstrap_error',
        user: null,
        notice: meRes.message,
        errorRequestId: meRes.requestId ?? null,
      });
      return;
    }

    await this.storage.saveRefreshSession({
      refreshToken: refreshRes.data.refreshToken,
      refreshExpiresAt: refreshRes.data.refreshExpiresAt,
      user: meRes.data.user,
      lastOnlineVerifiedAt: new Date().toISOString(),
    });
    await accountDatabaseManager.openForAccount(meRes.data.user.id);
    if (myEpoch !== this.sessionEpoch || controller.signal.aborted) {
      return;
    }

    this.accessToken = refreshRes.data.accessToken;
    this.refreshToken = refreshRes.data.refreshToken;
    this.publish({
      status: 'authenticated',
      user: meRes.data.user,
      notice: null,
      errorRequestId: null,
      isOfflineSession: false,
    });
  }

  public async signInWithBundle(
    bundle: AuthTokenBundle,
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    this.cancelInFlightAuthWork();
    const myEpoch = ++this.sessionEpoch;

    const saved = await this.storage.saveRefreshSession({
      refreshToken: bundle.refreshToken,
      refreshExpiresAt: bundle.refreshExpiresAt,
      user: bundle.user,
      lastOnlineVerifiedAt: new Date().toISOString(),
    });

    if (myEpoch !== this.sessionEpoch) {
      return {
        ok: false,
        message: 'Sign-in was superseded by another session action.',
      };
    }

    if (!saved.ok) {
      this.accessToken = null;
      this.refreshToken = null;
      return {
        ok: false,
        message: 'Unable to save session credentials securely on this device.',
      };
    }

    await accountDatabaseManager.openForAccount(bundle.user.id);
    if (myEpoch !== this.sessionEpoch) {
      await accountDatabaseManager.closeCurrent();
      return {
        ok: false,
        message: 'Sign-in was superseded by another session action.',
      };
    }

    this.accessToken = bundle.accessToken;
    this.refreshToken = bundle.refreshToken;
    this.publish({
      status: 'authenticated',
      user: bundle.user,
      notice: null,
      errorRequestId: null,
      isOfflineSession: false,
    });
    return { ok: true };
  }

  public async refreshCurrentUser(): Promise<
    ApiClientResult<{ user: SafeUser }>
  > {
    const myEpoch = this.sessionEpoch;
    const res = await this.authApi.getMe();
    if (
      myEpoch === this.sessionEpoch &&
      res.ok &&
      this.snapshot.status === 'authenticated'
    ) {
      this.publish({
        ...this.snapshot,
        user: res.data.user,
      });
    }
    return res;
  }

  public async logout(): Promise<AuthLogoutOutcome> {
    const tokenToRevoke = this.refreshToken;
    this.cancelInFlightAuthWork();
    this.sessionEpoch += 1;
    this.accessToken = null;
    this.refreshToken = null;

    let credentialForRevocation = tokenToRevoke;
    if (credentialForRevocation === null) {
      const stored = await this.storage.getRefreshSession();
      if (stored.ok && stored.value !== null) {
        credentialForRevocation = stored.value.refreshToken;
      }
    }

    await this.storage.clearRefreshSession();
    await accountDatabaseManager.closeCurrent();

    let serverRevoked = true;
    let notice: string | undefined;

    if (credentialForRevocation !== null) {
      const revokeRes = await this.authApi.logout(credentialForRevocation);
      if (!revokeRes.ok) {
        serverRevoked = false;
        notice =
          'Signed out on this device. Server session revocation could not be confirmed offline.';
      }
    }

    this.publish({
      status: 'unauthenticated',
      user: null,
      notice: notice ?? null,
      errorRequestId: null,
    });

    return {
      serverRevoked,
      ...(notice !== undefined ? { notice } : {}),
    };
  }

  private async handleUnauthorized(
    failedAccessToken: string | undefined,
    signal?: AbortSignal,
  ): Promise<string | null> {
    if (signal?.aborted) {
      return null;
    }

    // Delayed 401 guard: if another caller already rotated to a newer access token, reuse it without rotating again.
    if (
      this.accessToken !== null &&
      failedAccessToken !== undefined &&
      this.accessToken !== failedAccessToken
    ) {
      return this.accessToken;
    }

    if (
      this.inflightRefresh !== null &&
      this.inflightRefreshEpoch === this.sessionEpoch
    ) {
      return raceWithAbort(this.inflightRefresh, signal);
    }

    const myEpoch = this.sessionEpoch;
    const currentRefreshToken = this.refreshToken;
    if (currentRefreshToken === null) {
      await this.expireSession(
        'Your session has expired. Please sign in again.',
      );
      return null;
    }

    const controller = new AbortController();
    this.activeAbortController = controller;

    const refreshPromise = (async (): Promise<string | null> => {
      const refreshRes = await this.authApi.refresh(
        currentRefreshToken,
        controller.signal,
      );

      if (myEpoch !== this.sessionEpoch || controller.signal.aborted) {
        return null;
      }

      if (!refreshRes.ok) {
        if (refreshRes.status === 401 || refreshRes.status === 403) {
          await this.expireSession(
            refreshRes.status === 403
              ? refreshRes.message
              : 'Your session has expired. Please sign in again.',
            myEpoch,
            refreshRes.requestId,
          );
        }
        return null;
      }

      const saved = await this.storage.saveRefreshSession({
        refreshToken: refreshRes.data.refreshToken,
        refreshExpiresAt: refreshRes.data.refreshExpiresAt,
        ...(this.snapshot.user !== null ? { user: this.snapshot.user } : {}),
        lastOnlineVerifiedAt: new Date().toISOString(),
      });

      if (myEpoch !== this.sessionEpoch) {
        return null;
      }

      if (!saved.ok) {
        await this.expireSession(
          'Unable to persist updated session securely on this device. Please sign in again.',
          myEpoch,
        );
        return null;
      }

      this.accessToken = refreshRes.data.accessToken;
      this.refreshToken = refreshRes.data.refreshToken;
      return refreshRes.data.accessToken;
    })().finally(() => {
      if (this.inflightRefreshEpoch === myEpoch) {
        this.inflightRefresh = null;
        this.inflightRefreshEpoch = -1;
        this.activeAbortController = null;
      }
    });

    this.inflightRefresh = refreshPromise;
    this.inflightRefreshEpoch = myEpoch;

    return raceWithAbort(refreshPromise, signal);
  }

  private async expireSession(
    notice: string,
    expectedEpoch: number = this.sessionEpoch,
    requestId?: string,
  ): Promise<void> {
    if (expectedEpoch !== this.sessionEpoch) {
      return;
    }
    this.sessionEpoch += 1;
    this.accessToken = null;
    this.refreshToken = null;
    await this.storage.clearRefreshSession();
    await accountDatabaseManager.closeCurrent();
    this.publish({
      status: 'unauthenticated',
      user: null,
      notice,
      errorRequestId: requestId ?? null,
    });
  }
}
