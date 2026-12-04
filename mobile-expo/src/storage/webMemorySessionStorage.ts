import type { StoredRefreshSession } from '../../../mobile/src/features/auth/types/auth.types';
import type {
  SecureSessionStorage,
  SecureStorageResult,
} from '../../../mobile/src/infrastructure/storage/secureSessionStorage';

function cloneSession(
  session: StoredRefreshSession | null,
): StoredRefreshSession | null {
  return session === null ? null : { ...session };
}

/**
 * Web-only in-memory session storage for browser demos.
 * Native Android/iOS builds continue to use ExpoSecureSessionStorage / Keychain.
 */
export class WebMemorySessionStorage implements SecureSessionStorage {
  private session: StoredRefreshSession | null = null;

  async getRefreshSession(): Promise<
    SecureStorageResult<StoredRefreshSession | null>
  > {
    return { ok: true, value: cloneSession(this.session) };
  }

  async saveRefreshSession(
    session: StoredRefreshSession,
  ): Promise<SecureStorageResult<void>> {
    this.session = cloneSession(session);
    return { ok: true, value: undefined };
  }

  async clearRefreshSession(): Promise<SecureStorageResult<void>> {
    this.session = null;
    return { ok: true, value: undefined };
  }
}
