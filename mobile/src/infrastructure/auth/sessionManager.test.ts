import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import type { StoredRefreshSession } from '../../features/auth/types/auth.types';
import { resolveMobileEnvConfig } from '../../shared/constants/env';
import { ApiClient } from '../api/apiClient';
import type {
  SecureSessionStorage,
  SecureStorageResult,
} from '../storage/secureSessionStorage';
import { SessionManager } from './sessionManager';

class InMemoryTestStorage implements SecureSessionStorage {
  public value: StoredRefreshSession | null;
  public failNextSave = false;
  public saveCount = 0;
  public clearCount = 0;

  constructor(initial: StoredRefreshSession | null = null) {
    this.value = initial;
  }

  async getRefreshSession(): Promise<
    SecureStorageResult<StoredRefreshSession | null>
  > {
    return { ok: true, value: this.value };
  }

  async saveRefreshSession(
    session: StoredRefreshSession,
  ): Promise<SecureStorageResult<void>> {
    if (this.failNextSave) {
      this.failNextSave = false;
      return { ok: false, message: 'Simulated Keychain failure' };
    }
    this.saveCount += 1;
    this.value = session;
    return { ok: true, value: undefined };
  }

  async clearRefreshSession(): Promise<SecureStorageResult<void>> {
    this.clearCount += 1;
    this.value = null;
    return { ok: true, value: undefined };
  }
}

function makeAxiosConfig(): InternalAxiosRequestConfig {
  return { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
}

const TEST_ENV = resolveMobileEnvConfig({
  appEnv: 'development',
  isDev: true,
  apiBaseUrl: 'http://localhost:5000',
});

const SAMPLE_USER = {
  id: 'user-1',
  name: 'Priya Sharma',
  email: 'priya@example.com',
  isVerified: false,
  status: 'active' as const,
  createdAt: '2026-12-03T00:00:00.000Z',
  updatedAt: '2026-12-03T00:00:00.000Z',
};

describe('SessionManager single-flight refresh, restore, and logout guards', () => {
  it('restores a valid session on bootstrap and recovers from transient offline errors', async () => {
    const storage = new InMemoryTestStorage({
      refreshToken: 'r0-'.padEnd(64, 'a'),
      refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    let failNetwork = true;
    const adapter: AxiosAdapter = async config => {
      if (failNetwork) {
        throw new AxiosError('Network Error', 'ERR_NETWORK', config);
      }
      if (config.url?.endsWith('/auth/refresh')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Refreshed',
            data: {
              accessToken: 'access-restored',
              refreshToken: 'r1-'.padEnd(64, 'b'),
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            },
          },
        };
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: {
          success: true,
          message: 'Me',
          data: { user: SAMPLE_USER },
        },
      };
    };

    const client = new ApiClient({ env: TEST_ENV, httpAdapter: adapter });
    const manager = new SessionManager({ apiClient: client, storage });

    await manager.bootstrap();
    expect(manager.getSnapshot().status).toBe('bootstrap_error');

    failNetwork = false;
    await manager.bootstrap();
    expect(manager.getSnapshot().status).toBe('authenticated');
    expect(manager.getSnapshot().user?.email).toBe('priya@example.com');
    expect(storage.value?.refreshToken).toBe('r1-'.padEnd(64, 'b'));
  });

  it('clears credentials when refresh is explicitly rejected with 401 on bootstrap', async () => {
    const storage = new InMemoryTestStorage({
      refreshToken: 'r0-'.padEnd(64, 'a'),
      refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    const adapter: AxiosAdapter = async config => {
      throw new AxiosError(
        'Unauthorized',
        'ERR_BAD_REQUEST',
        config,
        undefined,
        {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config: makeAxiosConfig(),
          data: {
            success: false,
            message: 'Invalid or expired refresh token',
            error: { code: 'INVALID_REFRESH_TOKEN' },
            requestId: 'req-401',
          },
        },
      );
    };

    const client = new ApiClient({ env: TEST_ENV, httpAdapter: adapter });
    const manager = new SessionManager({ apiClient: client, storage });

    await manager.bootstrap();
    expect(manager.getSnapshot().status).toBe('unauthenticated');
    expect(storage.value).toBeNull();
  });

  it('runs a single-flight refresh for concurrent 401s and avoids extra rotation on delayed 401s', async () => {
    const storage = new InMemoryTestStorage();
    let refreshCallCount = 0;

    const adapter: AxiosAdapter = async config => {
      if (config.url?.endsWith('/auth/refresh')) {
        refreshCallCount += 1;
        await new Promise<void>(resolve => {
          setTimeout(() => resolve(), 20);
        });
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Refreshed',
            data: {
              accessToken: 'access-new-1',
              refreshToken: 'r1-'.padEnd(64, 'c'),
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            },
          },
        };
      }

      const authHeader = config.headers?.Authorization;
      if (authHeader !== 'Bearer access-new-1') {
        throw new AxiosError(
          'Unauthorized',
          'ERR_BAD_REQUEST',
          config,
          undefined,
          {
            status: 401,
            statusText: 'Unauthorized',
            headers: {},
            config: makeAxiosConfig(),
            data: {
              success: false,
              message: 'Expired access token',
              error: { code: 'INVALID_ACCESS_TOKEN' },
              requestId: 'req-expired',
            },
          },
        );
      }

      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
        data: {
          success: true,
          message: 'OK',
          data: { user: SAMPLE_USER },
        },
      };
    };

    const client = new ApiClient({ env: TEST_ENV, httpAdapter: adapter });
    const manager = new SessionManager({ apiClient: client, storage });

    await manager.signInWithBundle({
      user: SAMPLE_USER,
      accessToken: 'access-old-0',
      refreshToken: 'r0-'.padEnd(64, 'a'),
      tokenType: 'Bearer',
      expiresInSeconds: 900,
      refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    // 3 concurrent protected calls all get 401 on access-old-0
    const results = await Promise.all([
      client.requestV1('/auth/me'),
      client.requestV1('/auth/me'),
      client.requestV1('/auth/me'),
    ]);

    expect(refreshCallCount).toBe(1);
    expect(results.every(r => r.ok)).toBe(true);

    // Delayed 401 arriving with access-old-0 after access-new-1 is already active must NOT rotate again
    const delayedRes = await client.requestV1('/auth/me', {
      headers: { Authorization: 'Bearer access-old-0' },
    });
    expect(delayedRes.ok).toBe(true);
    expect(refreshCallCount).toBe(1);
  });

  it('expires session safely if secure storage fails after backend rotation', async () => {
    const storage = new InMemoryTestStorage();
    const adapter: AxiosAdapter = async config => {
      if (config.url?.endsWith('/auth/refresh')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Refreshed',
            data: {
              accessToken: 'access-new',
              refreshToken: 'r1-'.padEnd(64, 'd'),
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            },
          },
        };
      }
      throw new AxiosError(
        'Unauthorized',
        'ERR_BAD_REQUEST',
        config,
        undefined,
        {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config: makeAxiosConfig(),
          data: {
            success: false,
            message: 'Expired',
            error: { code: 'INVALID_ACCESS_TOKEN' },
            requestId: 'req-401',
          },
        },
      );
    };

    const client = new ApiClient({ env: TEST_ENV, httpAdapter: adapter });
    const manager = new SessionManager({ apiClient: client, storage });

    await manager.signInWithBundle({
      user: SAMPLE_USER,
      accessToken: 'access-old',
      refreshToken: 'r0-'.padEnd(64, 'a'),
      tokenType: 'Bearer',
      expiresInSeconds: 900,
      refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    storage.failNextSave = true;
    const res = await client.requestV1('/auth/me');
    expect(res.ok).toBe(false);
    expect(manager.getSnapshot().status).toBe('unauthenticated');
    expect(storage.value).toBeNull();
  });

  it('prevents an in-flight refresh from restoring auth after logout, and handles offline logout', async () => {
    const storage = new InMemoryTestStorage();
    let resolveRefresh!: () => void;

    const adapter: AxiosAdapter = async config => {
      if (config.url?.endsWith('/auth/refresh')) {
        await new Promise<void>(resolve => {
          resolveRefresh = resolve;
        });
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Refreshed',
            data: {
              accessToken: 'access-zombie',
              refreshToken: 'r1-'.padEnd(64, 'e'),
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            },
          },
        };
      }
      if (config.url?.endsWith('/auth/logout')) {
        throw new AxiosError('Network Error', 'ERR_NETWORK', config);
      }
      throw new AxiosError(
        'Unauthorized',
        'ERR_BAD_REQUEST',
        config,
        undefined,
        {
          status: 401,
          statusText: 'Unauthorized',
          headers: {},
          config: makeAxiosConfig(),
          data: {
            success: false,
            message: 'Expired',
            error: { code: 'INVALID_ACCESS_TOKEN' },
            requestId: 'req-401',
          },
        },
      );
    };

    const client = new ApiClient({ env: TEST_ENV, httpAdapter: adapter });
    const manager = new SessionManager({ apiClient: client, storage });

    await manager.signInWithBundle({
      user: SAMPLE_USER,
      accessToken: 'access-old',
      refreshToken: 'r0-'.padEnd(64, 'a'),
      tokenType: 'Bearer',
      expiresInSeconds: 900,
      refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });

    const protectedCall = client.requestV1('/auth/me');
    await new Promise<void>(resolve => {
      setTimeout(() => resolve(), 10);
    });

    // User logs out while offline and while refresh is still in flight
    const logoutOutcome = await manager.logout();
    expect(logoutOutcome.serverRevoked).toBe(false);
    expect(manager.getSnapshot().status).toBe('unauthenticated');
    expect(storage.value).toBeNull();

    // Now the in-flight refresh finishes; it MUST NOT restore auth or overwrite storage
    resolveRefresh();
    await protectedCall;
    expect(manager.getSnapshot().status).toBe('unauthenticated');
    expect(storage.value).toBeNull();
  });
});
