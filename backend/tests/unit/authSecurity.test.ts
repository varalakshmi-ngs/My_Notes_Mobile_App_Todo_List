import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';
import {
  generateOpaqueToken,
  hashPassword,
  issueAccessJwt,
  sha256Hex,
  verifyAccessJwt,
  verifyPassword,
} from '../../src/utils/crypto.js';
import {
  loginBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
} from '../../src/validators/auth.validator.js';

function makeEnv(overrides: Record<string, string | undefined> = {}) {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/nuhvin_unit',
    JWT_ACCESS_SECRET: 'current-test-access-secret-minimum-32-chars',
    JWT_ISSUER: 'nuhvin-todo-api',
    JWT_AUDIENCE: 'nuhvin-todo-mobile',
    ACCESS_TOKEN_TTL: '15m',
    ...overrides,
  });
}

describe('Phase 2 crypto and validator security', () => {
  it('hashes and verifies passwords with Argon2id without truncation up to 128 chars', async () => {
    const base100 = `${'a'.repeat(98)}1A`;
    const variant100 = `${'a'.repeat(98)}1B`;

    const hash = await hashPassword(base100);
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(hash, base100)).toBe(true);
    expect(await verifyPassword(hash, variant100)).toBe(false);
  });

  it('issues and verifies HS256 JWTs with issuer, audience, and key rotation support', async () => {
    const oldSecret = 'previous-rotated-access-secret-32-chars-min';
    const currentSecret = 'current-test-access-secret-minimum-32-chars';

    const oldEnv = makeEnv({ JWT_ACCESS_SECRET: oldSecret });
    const rotatedEnv = makeEnv({
      JWT_ACCESS_SECRET: currentSecret,
      JWT_ACCESS_PREVIOUS_SECRETS: oldSecret,
    });
    const wrongAudEnv = makeEnv({
      JWT_ACCESS_SECRET: currentSecret,
      JWT_AUDIENCE: 'other-client',
    });

    const tokenFromOldKey = await issueAccessJwt(
      { sub: '507f1f77bcf86cd799439011', sid: 'family-1', cv: 1 },
      oldEnv,
    );

    expect(await verifyAccessJwt(tokenFromOldKey, rotatedEnv)).toEqual({
      sub: '507f1f77bcf86cd799439011',
      sid: 'family-1',
      cv: 1,
    });
    expect(await verifyAccessJwt(tokenFromOldKey, wrongAudEnv)).toBeNull();
    expect(await verifyAccessJwt('not.a.jwt', rotatedEnv)).toBeNull();
  });

  it('generates high-entropy opaque tokens and deterministic SHA-256 digests', () => {
    const t1 = generateOpaqueToken();
    const t2 = generateOpaqueToken();
    expect(t1).not.toBe(t2);
    expect(t1.length).toBeGreaterThanOrEqual(64);
    expect(sha256Hex(t1)).toHaveLength(64);
    expect(sha256Hex(t1)).not.toBe(t1);
  });

  it('rejects unknown fields and invalid inputs in strict auth schemas', () => {
    const badRegister = registerBodySchema.safeParse({
      name: 'Priya',
      email: 'priya@example.com',
      password: 'maple-river-lantern-2026',
      phone: '+919876543210',
      status: 'active',
      isVerified: true,
    });
    expect(badRegister.success).toBe(false);

    const badLogin = loginBodySchema.safeParse({
      email: 'not-an-email',
      password: '',
    });
    expect(badLogin.success).toBe(false);
  });

  it('requires valid phone numbers and normalizes to E.164 on registration', () => {
    const missingPhone = registerBodySchema.safeParse({
      name: 'Priya Sharma',
      email: 'priya@example.com',
      password: 'maple-river-lantern-2026',
    });
    expect(missingPhone.success).toBe(false);

    const invalidPhone = registerBodySchema.safeParse({
      name: 'Priya Sharma',
      email: 'priya@example.com',
      password: 'maple-river-lantern-2026',
      phone: '+9112345',
    });
    expect(invalidPhone.success).toBe(false);

    const indianFormatted = registerBodySchema.safeParse({
      name: 'Priya Sharma',
      email: 'priya@example.com',
      password: 'maple-river-lantern-2026',
      phone: '+91 98765 43210',
    });
    expect(indianFormatted.success).toBe(true);
    if (indianFormatted.success) {
      expect(indianFormatted.data.phone).toBe('+919876543210');
    }

    const usFormatted = registerBodySchema.safeParse({
      name: 'Alex Rivera',
      email: 'alex@example.com',
      password: 'maple-river-lantern-2026',
      phone: '+1 (415) 555-2671',
    });
    expect(usFormatted.success).toBe(true);
    if (usFormatted.success) {
      expect(usFormatted.data.phone).toBe('+14155552671');
    }
  });

  it('enforces 8-char NIST baseline for registration and reset while allowing existing login passwords', () => {
    // Rejects < 8 chars
    expect(
      registerBodySchema.safeParse({
        name: 'Priya Sharma',
        email: 'priya@example.com',
        password: 'Short7!',
        phone: '+919876543210',
      }).success,
    ).toBe(false);

    // Rejects common/compromised 8+ char passwords
    expect(
      registerBodySchema.safeParse({
        name: 'Priya Sharma',
        email: 'priya@example.com',
        password: 'password',
        phone: '+919876543210',
      }).success,
    ).toBe(false);

    expect(
      resetPasswordBodySchema.safeParse({
        token: 't'.repeat(48),
        newPassword: '12345678',
      }).success,
    ).toBe(false);

    // Allows >= 8 char passphrase with no forced character-class rules and >= 64 chars
    expect(
      registerBodySchema.safeParse({
        name: 'Priya Sharma',
        email: 'priya@example.com',
        password: 'oakriver',
        phone: '+919876543210',
      }).success,
    ).toBe(true);

    expect(
      resetPasswordBodySchema.safeParse({
        token: 't'.repeat(48),
        newPassword: 'pinecone',
      }).success,
    ).toBe(true);

    expect(
      resetPasswordBodySchema.safeParse({
        token: 't'.repeat(48),
        newPassword: 'quiet cedar lake lantern morning coffee walk seventy two chars long!!',
      }).success,
    ).toBe(true);

    // Legacy accounts with shorter passwords still pass login validation
    expect(
      loginBodySchema.safeParse({
        email: 'legacy@example.com',
        password: 'Demo1!',
      }).success,
    ).toBe(true);
  });
});
