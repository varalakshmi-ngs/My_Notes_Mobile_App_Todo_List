import * as SecureStore from 'expo-secure-store';
import type { StoredRefreshSession } from '../../../mobile/src/features/auth/types/auth.types';
import type {
  SecureSessionStorage,
  SecureStorageResult,
} from '../../../mobile/src/infrastructure/storage/secureSessionStorage';
import type { MobileAppEnvironment } from '../../../mobile/src/shared/constants/env';

function buildExpoStorageKey(appEnv: MobileAppEnvironment): string {
  // expo-secure-store keys allow alphanumeric, '.', '-', '_'
  return `com.nuhvin.todo.auth.${appEnv}.refresh_session`;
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

export class ExpoSecureSessionStorage implements SecureSessionStorage {
  private readonly storageKey: string;

  constructor(appEnv: MobileAppEnvironment = 'development') {
    this.storageKey = buildExpoStorageKey(appEnv);
  }

  async getRefreshSession(): Promise<
    SecureStorageResult<StoredRefreshSession | null>
  > {
    try {
      const raw = await SecureStore.getItemAsync(this.storageKey);
      if (raw === null) {
        return { ok: true, value: null };
      }
      const parsed: unknown = JSON.parse(raw);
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
      await SecureStore.setItemAsync(
        this.storageKey,
        JSON.stringify(session),
        {
          keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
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
      await SecureStore.deleteItemAsync(this.storageKey);
      return { ok: true, value: undefined };
    } catch {
      return {
        ok: false,
        message: 'Unable to clear stored session credentials on this device.',
      };
    }
  }
}
