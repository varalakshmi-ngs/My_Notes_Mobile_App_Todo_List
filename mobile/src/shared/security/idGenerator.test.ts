import {
  generateCorrelationId,
  generateDatabaseEncryptionKeyHex,
  generateLocalEntityId,
  generateOperationId,
  generateSecureUuid,
} from './idGenerator';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('cryptographically secure idGenerator', () => {
  it('generates valid, unique UUID v4 identifiers without fallback', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const id = generateSecureUuid();
      expect(id).toMatch(UUID_V4_REGEX);
      ids.add(id);
    }
    expect(ids.size).toBe(50);
    expect(generateOperationId()).toMatch(UUID_V4_REGEX);
    expect(generateCorrelationId()).toMatch(UUID_V4_REGEX);
    expect(generateLocalEntityId()).toMatch(/^local_[0-9a-f-]{36}$/i);
  });

  it('generates 256-bit hex encryption keys', () => {
    const key1 = generateDatabaseEncryptionKeyHex();
    const key2 = generateDatabaseEncryptionKeyHex();
    expect(key1).toMatch(/^[0-9a-f]{64}$/i);
    expect(key2).toMatch(/^[0-9a-f]{64}$/i);
    expect(key1).not.toBe(key2);
  });
});
