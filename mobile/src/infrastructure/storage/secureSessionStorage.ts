import * as Keychain from 'react-native-keychain';
import type { StoredRefreshSession } from '../../features/auth/types/auth.types';
import {
  MOBILE_ENV,
  type MobileAppEnvironment,
} from '../../shared/constants/env';

export type SecureStorageResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

export interface SecureSessionStorage {
  getRefreshSession(): Promise<
    SecureStorageResult<StoredRefreshSession | null>
  >;
  saveRefreshSession(
    session: StoredRefreshSession,
  ): Promise<SecureStorageResult<void>>;
  clearRefreshSession(): Promise<SecureStorageResult<void>>;
}

const STORAGE_ACCOUNT = 'nuhvin-refresh-session';

export function buildStorageServiceName(appEnv: MobileAppEnvironment): string {
  return `com.nuhvin.todo.auth.${appEnv}`;
}

function isValidStoredSession(value: unknown): value is StoredRefreshSession {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.refreshToken === 'string' &&
    record.refreshToken.length >= 32 &&
    typeof record.refreshExpiresAt === 'string' &&
    record.refreshExpiresAt.length > 0
  );
}

export class KeychainSecureSessionStorage implements SecureSessionStorage {
  private readonly service: string;

  constructor(appEnv: MobileAppEnvironment = MOBILE_ENV.appEnv) {
    this.service = buildStorageServiceName(appEnv);
  }

  async getRefreshSession(): Promise<
    SecureStorageResult<StoredRefreshSession | null>
  > {
    try {
      const credentials = await Keychain.getGenericPassword({
        service: this.service,
      });
      if (credentials === false) {
        return { ok: true, value: null };
      }

      const parsed: unknown = JSON.parse(credentials.password);
      if (!isValidStoredSession(parsed)) {
        await this.clearRefreshSession();
        return { ok: true, value: null };
      }

      return { ok: true, value: parsed };
    } catch {
      return {
        ok: false,
        message: 'Unable to read secure credentials on this device.',
      };
    }
  }

  async saveRefreshSession(
    session: StoredRefreshSession,
  ): Promise<SecureStorageResult<void>> {
    try {
      await Keychain.setGenericPassword(
        STORAGE_ACCOUNT,
        JSON.stringify(session),
        {
          service: this.service,
          accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        },
      );
      return { ok: true, value: undefined };
    } catch {
      return {
        ok: false,
        message: 'Unable to store session credentials securely on this device.',
      };
    }
  }

  async clearRefreshSession(): Promise<SecureStorageResult<void>> {
    try {
      await Keychain.resetGenericPassword({ service: this.service });
      return { ok: true, value: undefined };
    } catch {
      return {
        ok: false,
        message: 'Unable to clear stored session credentials on this device.',
      };
    }
  }
}
