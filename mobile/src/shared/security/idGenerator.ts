import { v4 as uuidv4 } from 'uuid';

/**
 * Generates a cryptographically secure UUID v4 backed by
 * `react-native-get-random-values` (must be imported in `index.js`).
 * Never falls back to `Math.random()` or timestamp-based generation.
 */
export function generateSecureUuid(): string {
  return uuidv4();
}

export function generateOperationId(): string {
  return uuidv4();
}

export function generateLocalEntityId(): string {
  return `local_${uuidv4()}`;
}

export function generateCorrelationId(): string {
  return uuidv4();
}

/**
 * Generates 32 cryptographically random bytes encoded as 64-char hex string
 * for local SQLCipher database encryption keys.
 */
export function generateDatabaseEncryptionKeyHex(): string {
  const cryptoObj = (
    globalThis as { crypto?: { getRandomValues?: <T extends ArrayBufferView>(arr: T) => T } }
  ).crypto;
  if (cryptoObj === undefined || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Cryptographic random number generator is unavailable on this device.');
  }
  const bytes = new Uint8Array(32);
  cryptoObj.getRandomValues(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}
