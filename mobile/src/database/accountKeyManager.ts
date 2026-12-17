import * as Keychain from 'react-native-keychain';
import { MOBILE_ENV } from '../shared/constants/env';
import { generateDatabaseEncryptionKeyHex } from '../shared/security/idGenerator';

const DB_KEY_ACCOUNT = 'nuhvin-db-key';

/**
 * Produces an opaque, filesystem-safe identifier from a user ID without
 * exposing any email address or PII in database filenames or Keychain service names.
 */
export function deriveOpaqueAccountRef(userId: string): string {
  // Simple FNV-1a 64-bit-like two-lane hash in pure JS so it works synchronously
  // and deterministically without exposing the raw userId or email in filenames.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < userId.length; i += 1) {
    const c = userId.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function getAccountDatabaseName(userId: string): string {
  const opaque = deriveOpaqueAccountRef(userId);
  return `nuhvin_acc_${MOBILE_ENV.appEnv}_${opaque}.sqlite`;
}

function getDatabaseKeychainService(userId: string): string {
  const opaque = deriveOpaqueAccountRef(userId);
  return `com.nuhvin.todo.dbkey.${MOBILE_ENV.appEnv}.${opaque}`;
}

export async function getOrCreateAccountDatabaseKey(userId: string): Promise<string> {
  const service = getDatabaseKeychainService(userId);
  const existing = await Keychain.getGenericPassword({ service });
  if (existing !== false && /^[0-9a-f]{64}$/i.test(existing.password)) {
    return existing.password;
  }

  const freshKey = generateDatabaseEncryptionKeyHex();
  await Keychain.setGenericPassword(DB_KEY_ACCOUNT, freshKey, {
    service,
    accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  return freshKey;
}
