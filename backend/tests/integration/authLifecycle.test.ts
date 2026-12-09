import { Writable } from 'node:stream';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { parseEnv } from '../../src/config/env.js';
import { RefreshSessionModel } from '../../src/models/RefreshSession.model.js';
import { UserModel } from '../../src/models/User.model.js';
import {
  MAX_ROTATION_HISTORY,
  RefreshSessionRepository,
} from '../../src/repositories/refreshSession.repository.js';
import { InMemoryRecoveryDeliveryAdapter } from '../../src/services/recoveryDelivery.service.js';
import type { ApiErrorEnvelope } from '../../src/utils/ApiError.js';
import { createLogger } from '../../src/utils/logger.js';

const testMongoUri = process.env.TEST_MONGODB_URI;
const TEST_JWT_SECRET = 'test-only-auth-lifecycle-secret-32-chars-min';

function buildEnv(overrides: Record<string, string | undefined> = {}) {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: testMongoUri ?? 'mongodb://127.0.0.1:27017/nuhvin_auth_test',
    CORS_ORIGIN: 'http://localhost:8081',
    JWT_ACCESS_SECRET: TEST_JWT_SECRET,
    LOG_LEVEL: 'info',
    RATE_LIMIT_MAX: '500',
    AUTH_LOGIN_RATE_LIMIT_MAX: '50',
    AUTH_REGISTER_RATE_LIMIT_MAX: '50',
    AUTH_REFRESH_RATE_LIMIT_MAX: '50',
    AUTH_RECOVERY_RATE_LIMIT_MAX: '50',
    PASSWORD_RECOVERY_MODE: 'capture',
    ...overrides,
  });
}

describe.skipIf(!testMongoUri)('Phase 2 auth lifecycle integration (MongoDB)', () => {
  let logChunks: string[] = [];
  let delivery: InMemoryRecoveryDeliveryAdapter;

  beforeAll(async () => {
    await connectDatabase({
      uri: testMongoUri!,
      connectTimeoutMs: 5000,
      logger: createLogger('silent'),
    });
    await UserModel.syncIndexes();
    await RefreshSessionModel.syncIndexes();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  beforeEach(async () => {
    logChunks = [];
    delivery = new InMemoryRecoveryDeliveryAdapter();
    await RefreshSessionModel.deleteMany({});
    await UserModel.deleteMany({});
  });

  function makeTestApp(envOverrides: Record<string, string | undefined> = {}) {
    const sink = new Writable({
      write(chunk: Buffer | string, _encoding, callback) {
        logChunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
        callback();
      },
    });
    return createApp({
      env: buildEnv(envOverrides),
      logger: createLogger('info', sink),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
      recoveryDelivery: delivery,
    });
  }

  it('registers, normalizes email and phone, rejects missing/invalid phone and duplicate registration, signs in, and serves /auth/me', async () => {
    const app = makeTestApp();
    const password = 'MapleRiverLantern2026';

    const missingPhoneRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Priya Sharma',
      email: 'missing.phone@example.com',
      password,
    });
    expect(missingPhoneRes.status).toBe(400);

    const regRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Priya Sharma',
      email: '  Priya.Test@Example.COM ',
      password,
      phone: '+91 98765 43210',
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body).toEqual({
      success: true,
      message: 'Account created successfully',
      data: {
        user: {
          id: expect.any(String) as unknown,
          name: 'Priya Sharma',
          email: 'priya.test@example.com',
          phone: '+919876543210',
          isVerified: false,
          status: 'active',
          createdAt: expect.any(String) as unknown,
          updatedAt: expect.any(String) as unknown,
        },
      },
    });
    const serializedReg = JSON.stringify(regRes.body);
    expect(serializedReg).not.toContain('passwordHash');
    expect(serializedReg).not.toContain(password);

    // Duplicate registration (normalized email + parallel race)
    const [dup1, dup2] = await Promise.all([
      request(app).post('/api/v1/auth/register').send({
        name: 'Another Name',
        email: 'priya.test@example.com',
        password,
        phone: '+919876543210',
      }),
      request(app).post('/api/v1/auth/register').send({
        name: 'Third Name',
        email: 'PRIYA.TEST@example.com',
        password,
        phone: '+919876543210',
      }),
    ]);
    expect(dup1.status).toBe(409);
    expect(dup2.status).toBe(409);

    // Generic invalid credentials for unknown & wrong password
    const unknownLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'nobody@example.com',
      password,
    });
    const wrongPassLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'priya.test@example.com',
      password: 'WrongPassword999',
    });
    expect(unknownLogin.status).toBe(401);
    expect(wrongPassLogin.status).toBe(401);
    expect((unknownLogin.body as ApiErrorEnvelope).error.code).toBe('INVALID_CREDENTIALS');
    expect((wrongPassLogin.body as ApiErrorEnvelope).error.code).toBe('INVALID_CREDENTIALS');
    expect((unknownLogin.body as ApiErrorEnvelope).message).toBe(
      (wrongPassLogin.body as ApiErrorEnvelope).message,
    );

    // Valid login
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'PRIYA.TEST@example.com',
      password,
      deviceId: 'pixel-api37-test',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers['cache-control']).toBe('no-store');
    const loginData = (
      loginRes.body as {
        data: { accessToken: string; refreshToken: string; user: { email: string } };
      }
    ).data;
    expect(loginData.user.email).toBe('priya.test@example.com');
    expect(typeof loginData.accessToken).toBe('string');
    expect(typeof loginData.refreshToken).toBe('string');

    // /auth/me with valid bearer
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginData.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.headers['cache-control']).toBe('no-store');
    expect((meRes.body as { data: { user: { email: string } } }).data.user.email).toBe(
      'priya.test@example.com',
    );

    // /auth/me rejects missing/invalid bearer
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer invalid.jwt.token'))
        .status,
    ).toBe(401);

    // Logs must not leak credentials
    const logs = logChunks.join('\n');
    expect(logs).not.toContain(password);
    expect(logs).not.toContain(loginData.accessToken);
    expect(logs).not.toContain(loginData.refreshToken);
  });

  it('allows legacy accounts without a phone number to sign in cleanly', async () => {
    const app = makeTestApp();
    const { hashPassword } = await import('../../src/utils/crypto.js');
    const legacyHash = await hashPassword('DemoPass1234');
    await UserModel.create({
      name: 'Legacy User',
      email: 'legacy@example.com',
      passwordHash: legacyHash,
      isVerified: false,
      status: 'active',
      credentialVersion: 1,
    });

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'legacy@example.com',
      password: 'DemoPass1234',
    });
    expect(loginRes.status).toBe(200);
    const body = loginRes.body as { data: { user: { email: string; phone?: string } } };
    expect(body.data.user.email).toBe('legacy@example.com');
    expect(body.data.user.phone).toBeUndefined();
  });

  it('enforces 8-character password minimum on registration', async () => {
    const app = makeTestApp();

    const tooShort = await request(app).post('/api/v1/auth/register').send({
      name: 'Short Pass',
      email: 'short8@example.com',
      password: 'oakrive',
      phone: '+919876543210',
    });
    expect(tooShort.status).toBe(400);

    const exactEight = await request(app).post('/api/v1/auth/register').send({
      name: 'Eight Pass',
      email: 'eight8@example.com',
      password: 'oakriver',
      phone: '+919876543210',
    });
    expect(exactEight.status).toBe(201);
  });

  it('rotates refresh tokens atomically, detects replay, isolates unrelated tokens, and handles concurrent races', async () => {
    const app = makeTestApp();
    const password = 'CedarLanternRiver2026!';

    await request(app).post('/api/v1/auth/register').send({
      name: 'Rotate User',
      email: 'rotate@example.com',
      password,
      phone: '+919876543210',
    });

    const loginA = await request(app).post('/api/v1/auth/login').send({
      email: 'rotate@example.com',
      password,
      deviceId: 'device-a',
    });
    const loginB = await request(app).post('/api/v1/auth/login').send({
      email: 'rotate@example.com',
      password,
      deviceId: 'device-b',
    });

    const sessionA = (loginA.body as { data: { accessToken: string; refreshToken: string } }).data;
    const sessionB = (loginB.body as { data: { accessToken: string; refreshToken: string } }).data;

    // Rotate A: T0 -> T1
    const rot1 = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: sessionA.refreshToken });
    expect(rot1.status).toBe(200);
    expect(rot1.headers['cache-control']).toBe('no-store');
    const sessionA1 = (rot1.body as { data: { accessToken: string; refreshToken: string } }).data;
    expect(sessionA1.refreshToken).not.toBe(sessionA.refreshToken);

    // Arbitrary invalid refresh token must fail without revoking session A1 or B
    const arbitraryFail = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'x'.repeat(64) });
    expect(arbitraryFail.status).toBe(401);

    // Session A1 still valid; concurrent refresh of A1 allows at most ONE winner
    const [race1, race2] = await Promise.all([
      request(app).post('/api/v1/auth/refresh').send({ refreshToken: sessionA1.refreshToken }),
      request(app).post('/api/v1/auth/refresh').send({ refreshToken: sessionA1.refreshToken }),
    ]);
    const statuses = [race1.status, race2.status].sort();
    expect(statuses).toEqual([200, 401]);

    // Replay of older T0 MUST revoke the entire family A (including A2) while leaving device B active!
    const winnerData = (
      (race1.status === 200 ? race1.body : race2.body) as {
        data: { accessToken: string; refreshToken: string };
      }
    ).data;

    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: sessionA.refreshToken });
    expect(replayRes.status).toBe(401);
    expect((replayRes.body as ApiErrorEnvelope).error.code).toBe('REFRESH_TOKEN_REUSED');

    // Replacement token from family A must now also be revoked
    const afterReuseRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: winnerData.refreshToken });
    expect(afterReuseRefresh.status).toBe(401);

    // Access JWT from family A must now also fail /auth/me
    const afterReuseMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${winnerData.accessToken}`);
    expect(afterReuseMe.status).toBe(401);

    // Device B remains completely isolated and active
    const deviceBMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${sessionB.accessToken}`);
    expect(deviceBMe.status).toBe(200);

    // Idempotent logout revokes B with 204 empty body
    const logout1 = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: sessionB.refreshToken });
    expect(logout1.status).toBe(204);
    expect(logout1.text).toBe('');

    const logout2 = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: sessionB.refreshToken });
    expect(logout2.status).toBe(204);

    // Device B access token & refresh token both rejected after logout
    expect(
      (
        await request(app)
          .get('/api/v1/auth/me')
          .set('Authorization', `Bearer ${sessionB.accessToken}`)
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: sessionB.refreshToken })
      ).status,
    ).toBe(401);
  });

  it('rejects expired sessions, enforces history cap, and blocks suspended accounts', async () => {
    const app = makeTestApp();
    const password = 'MapleHarborBridge2026!';

    await request(app).post('/api/v1/auth/register').send({
      name: 'Policy User',
      email: 'policy@example.com',
      password,
      phone: '+919876543210',
    });

    const login = await request(app).post('/api/v1/auth/login').send({
      email: 'policy@example.com',
      password,
    });
    const tokens = (login.body as { data: { accessToken: string; refreshToken: string } }).data;

    // Force history cap on this session
    await RefreshSessionModel.updateOne(
      {},
      {
        $set: {
          previousTokenHashes: Array.from({ length: MAX_ROTATION_HISTORY }, (_, i) => `h-${i}`),
        },
      },
    );
    const capRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: tokens.refreshToken });
    expect(capRes.status).toBe(401);
    expect((capRes.body as ApiErrorEnvelope).error.code).toBe('SESSION_REAUTH_REQUIRED');

    // Fresh login -> expire session -> refresh & /me fail
    const login2 = await request(app).post('/api/v1/auth/login').send({
      email: 'policy@example.com',
      password,
    });
    const tokens2 = (login2.body as { data: { accessToken: string; refreshToken: string } }).data;
    await RefreshSessionModel.updateMany(
      { revokedAt: null },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );
    expect(
      (await request(app).post('/api/v1/auth/refresh').send({ refreshToken: tokens2.refreshToken }))
        .status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .get('/api/v1/auth/me')
          .set('Authorization', `Bearer ${tokens2.accessToken}`)
      ).status,
    ).toBe(401);

    // Fresh login -> suspend account -> /me, refresh, and login all return 403 ACCOUNT_INACTIVE
    const login3 = await request(app).post('/api/v1/auth/login').send({
      email: 'policy@example.com',
      password,
    });
    const tokens3 = (login3.body as { data: { accessToken: string; refreshToken: string } }).data;
    await UserModel.updateOne({ email: 'policy@example.com' }, { $set: { status: 'suspended' } });

    const suspendedMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tokens3.accessToken}`);
    expect(suspendedMe.status).toBe(403);
    expect((suspendedMe.body as ApiErrorEnvelope).error.code).toBe('ACCOUNT_INACTIVE');

    const suspendedRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: tokens3.refreshToken });
    expect(suspendedRefresh.status).toBe(403);

    const suspendedLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'policy@example.com',
      password,
    });
    expect(suspendedLogin.status).toBe(403);
  });

  it('handles forgot-password, parallel single-consume reset-password, session invalidation, and disabled mode', async () => {
    const app = makeTestApp();
    const oldPassword = 'InitialPassphrase2026';
    const newPassword = 'ReplacedPassphrase2026';

    await request(app).post('/api/v1/auth/register').send({
      name: 'Recovery User',
      email: 'recovery@example.com',
      password: oldPassword,
      phone: '+919876543210',
    });

    const loginBefore = await request(app).post('/api/v1/auth/login').send({
      email: 'recovery@example.com',
      password: oldPassword,
    });
    const oldTokens = (loginBefore.body as { data: { accessToken: string; refreshToken: string } })
      .data;

    // Generic 200 for unknown and active accounts
    const forgotUnknown = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'does-not-exist@example.com' });
    const forgotKnown = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'recovery@example.com' });

    expect(forgotUnknown.status).toBe(200);
    expect(forgotKnown.status).toBe(200);
    expect(forgotUnknown.body).toEqual(forgotKnown.body);

    const captured1 = delivery.getLatestForEmail('recovery@example.com');
    expect(captured1).toBeDefined();
    expect(delivery.getDeliveries()).toHaveLength(1);

    // Second forgot-password invalidates first token
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'recovery@example.com' });
    const captured2 = delivery.getLatestForEmail('recovery@example.com');
    expect(captured2).toBeDefined();
    expect(captured2!.resetToken).not.toBe(captured1!.resetToken);

    const staleTokenAttempt = await request(app).post('/api/v1/auth/reset-password').send({
      token: captured1!.resetToken,
      newPassword,
    });
    expect(staleTokenAttempt.status).toBe(400);

    // Parallel reset-password with valid token -> exactly ONE succeeds
    const [resetA, resetB] = await Promise.all([
      request(app).post('/api/v1/auth/reset-password').send({
        token: captured2!.resetToken,
        newPassword,
      }),
      request(app).post('/api/v1/auth/reset-password').send({
        token: captured2!.resetToken,
        newPassword,
      }),
    ]);
    expect([resetA.status, resetB.status].sort()).toEqual([200, 400]);

    // Prior access JWT and prior refresh token are both rejected immediately
    expect(
      (
        await request(app)
          .get('/api/v1/auth/me')
          .set('Authorization', `Bearer ${oldTokens.accessToken}`)
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: oldTokens.refreshToken })
      ).status,
    ).toBe(401);

    // Old password rejected, replacement password succeeds
    expect(
      (
        await request(app).post('/api/v1/auth/login').send({
          email: 'recovery@example.com',
          password: oldPassword,
        })
      ).status,
    ).toBe(401);

    const relogin = await request(app).post('/api/v1/auth/login').send({
      email: 'recovery@example.com',
      password: newPassword,
    });
    expect(relogin.status).toBe(200);

    // Expired reset token rejected
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'recovery@example.com' });
    const captured3 = delivery.getLatestForEmail('recovery@example.com');
    await mongoose.connection
      .collection('users')
      .updateOne(
        { email: 'recovery@example.com' },
        { $set: { resetTokenExpiresAt: new Date(Date.now() - 60_000) } },
      );
    const expiredReset = await request(app).post('/api/v1/auth/reset-password').send({
      token: captured3!.resetToken,
      newPassword: 'AnotherPassphrase2026',
    });
    expect(expiredReset.status).toBe(400);

    // Logs must never contain raw recovery tokens
    const logs = logChunks.join('\n');
    expect(logs).not.toContain(captured1!.resetToken);
    expect(logs).not.toContain(captured2!.resetToken);
    expect(logs).not.toContain(captured3!.resetToken);
    expect(logs).not.toContain(newPassword);

    // Disabled recovery mode returns uniform 503 before account lookup
    const disabledApp = createApp({
      env: buildEnv({ PASSWORD_RECOVERY_MODE: 'disabled' }),
      logger: createLogger('silent'),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
    });
    const disabledForgot = await request(disabledApp)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'recovery@example.com' });
    expect(disabledForgot.status).toBe(503);
    expect((disabledForgot.body as ApiErrorEnvelope).error.code).toBe('RECOVERY_UNAVAILABLE');
  });

  it('enforces dedicated auth rate limits on login and recovery routes', async () => {
    const app = makeTestApp({
      AUTH_LOGIN_RATE_LIMIT_MAX: '2',
      AUTH_RECOVERY_RATE_LIMIT_MAX: '2',
    });

    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'a@example.com', password: 'Password123' });
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'a@example.com', password: 'Password123' });
    const limitedLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'a@example.com', password: 'Password123' });
    expect(limitedLogin.status).toBe(429);
    expect((limitedLogin.body as ApiErrorEnvelope).error.code).toBe('RATE_LIMITED');

    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'a@example.com' });
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'a@example.com' });
    const limitedForgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'a@example.com' });
    expect(limitedForgot.status).toBe(429);

    // Health endpoints stay unaffected
    expect((await request(app).get('/health/live')).status).toBe(200);
    expect((await request(app).get('/health/ready')).status).toBe(200);
  });

  it('invalidates old credentials before delayed reset cleanup and preserves a new login during the cleanup window', async () => {
    const app = makeTestApp();
    const oldPassword = 'OldPassphrase2026!';
    const newPassword = 'NewPassphrase2026!';

    await request(app).post('/api/v1/auth/register').send({
      name: 'Race Cleanup User',
      email: 'race-cleanup@example.com',
      password: oldPassword,
      phone: '+919876543210',
    });

    const oldLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'race-cleanup@example.com',
      password: oldPassword,
    });
    const oldTokens = (oldLogin.body as { data: { accessToken: string; refreshToken: string } })
      .data;

    await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'race-cleanup@example.com' });
    const captured = delivery.getLatestForEmail('race-cleanup@example.com');
    expect(captured).toBeDefined();

    // Hold bulk session cleanup until after old-credential checks and new-password login complete
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const origRevokeAll = RefreshSessionRepository.prototype.revokeAllForUser;
    let releaseCleanup!: () => void;
    let cleanupReached!: () => void;
    const cleanupEnteredPromise = new Promise<void>((resolve) => {
      cleanupReached = resolve;
    });
    const cleanupGatePromise = new Promise<void>((resolve) => {
      releaseCleanup = resolve;
    });

    const spy = vi
      .spyOn(RefreshSessionRepository.prototype, 'revokeAllForUser')
      .mockImplementation(async function (this: RefreshSessionRepository, ...args) {
        cleanupReached();
        await cleanupGatePromise;
        return origRevokeAll.apply(this, args);
      });

    try {
      const resetPromise = Promise.resolve(
        request(app).post('/api/v1/auth/reset-password').send({
          token: captured!.resetToken,
          newPassword,
        }),
      );

      await cleanupEnteredPromise;

      // Before bulk cleanup finishes, old access JWT and old refresh token MUST already fail
      expect(
        (
          await request(app)
            .get('/api/v1/auth/me')
            .set('Authorization', `Bearer ${oldTokens.accessToken}`)
        ).status,
      ).toBe(401);
      expect(
        (
          await request(app)
            .post('/api/v1/auth/refresh')
            .send({ refreshToken: oldTokens.refreshToken })
        ).status,
      ).toBe(401);

      // Login with replacement password while cleanup is still delayed
      const newLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'race-cleanup@example.com',
        password: newPassword,
      });
      expect(newLogin.status).toBe(200);
      const newTokens = (newLogin.body as { data: { accessToken: string; refreshToken: string } })
        .data;

      // Release delayed cleanup from earlier reset
      releaseCleanup();
      const resetRes = await resetPromise;
      expect(resetRes.status).toBe(200);

      // New password session MUST NOT have been revoked by earlier reset's cleanup
      expect(
        (
          await request(app)
            .get('/api/v1/auth/me')
            .set('Authorization', `Bearer ${newTokens.accessToken}`)
        ).status,
      ).toBe(200);
      expect(
        (
          await request(app)
            .post('/api/v1/auth/refresh')
            .send({ refreshToken: newTokens.refreshToken })
        ).status,
      ).toBe(200);
    } finally {
      spy.mockRestore();
    }
  });

  it('lists active sessions scoped to authenticated user, excludes expired/revoked/rotated duplicates, and clears on reset', async () => {
    const app = createApp({
      env: buildEnv(),
      logger: createLogger('silent'),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
      recoveryDelivery: delivery,
    });

    await request(app).post('/api/v1/auth/register').send({
      name: 'Session User A',
      email: 'session-a@example.com',
      password: 'UserAPassword#2026',
      phone: '+919876543210',
    });
    await request(app).post('/api/v1/auth/register').send({
      name: 'Session User B',
      email: 'session-b@example.com',
      password: 'UserBPassword#2026',
      phone: '+919876543211',
    });

    const loginA1 = await request(app)
      .post('/api/v1/auth/login')
      .set('User-Agent', 'okhttp/4.12.0 Android/14')
      .send({
        email: 'session-a@example.com',
        password: 'UserAPassword#2026',
        deviceId: 'raw-secret-dev-a1',
      });
    const loginA2 = await request(app).post('/api/v1/auth/login').send({
      email: 'session-a@example.com',
      password: 'UserAPassword#2026',
    });
    const loginB = await request(app)
      .post('/api/v1/auth/login')
      .set('User-Agent', 'Mozilla/5.0 Chrome/130.0')
      .send({
        email: 'session-b@example.com',
        password: 'UserBPassword#2026',
      });

    const a1 = (loginA1.body as { data: { accessToken: string; refreshToken: string } }).data;
    const a2 = (loginA2.body as { data: { accessToken: string; refreshToken: string } }).data;
    const b1 = (loginB.body as { data: { accessToken: string; refreshToken: string } }).data;

    // Rotate A1 and ensure no duplicate session row is created
    const rotatedA1 = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: a1.refreshToken });
    expect(rotatedA1.status).toBe(200);
    const a1New = (rotatedA1.body as { data: { accessToken: string; refreshToken: string } }).data;

    const listA = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${a1New.accessToken}`);
    expect(listA.status).toBe(200);
    expect(listA.headers['cache-control']).toBe('no-store');
    const aBody = listA.body as {
      data: {
        items: Array<Record<string, unknown>>;
        page: { page: number; limit: number; total: number; hasMore: boolean };
      };
    };
    expect(aBody.data.items).toHaveLength(2);
    expect(aBody.data.page.total).toBe(2);
    expect(aBody.data.items[0]?.deviceLabel).toBe('Android device');
    expect(aBody.data.items[0]?.isCurrent).toBe(true);
    expect(aBody.data.items[1]?.deviceLabel).toBe('Unknown device');
    expect(aBody.data.items[1]?.isCurrent).toBe(false);

    // Ensure no internal/sensitive fields leak
    const rawJson = JSON.stringify(listA.body);
    expect(rawJson).not.toContain('tokenHash');
    expect(rawJson).not.toContain('familyId');
    expect(rawJson).not.toContain('raw-secret-dev-a1');
    expect(rawJson).not.toContain('okhttp');

    // User B sees only User B's session
    const listB = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${b1.accessToken}`);
    expect(listB.status).toBe(200);
    const bBody = listB.body as { data: { items: Array<Record<string, unknown>> } };
    expect(bBody.data.items).toHaveLength(1);
    expect(bBody.data.items[0]?.deviceLabel).toBe('Web browser');

    // Logout A2 removes it from active sessions
    const logoutA2 = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: a2.refreshToken });
    expect(logoutA2.status).toBe(204);

    const listAAfterLogout = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${a1New.accessToken}`);
    expect(listAAfterLogout.status).toBe(200);
    expect((listAAfterLogout.body as { data: { items: unknown[] } }).data.items).toHaveLength(1);

    // Password reset revokes remaining session A1
    await request(app).post('/api/v1/auth/forgot-password').send({
      email: 'session-a@example.com',
    });
    const resetMsg = delivery.getLatestForEmail('session-a@example.com');
    expect(resetMsg).toBeDefined();
    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetMsg!.resetToken,
      newPassword: 'UserAPassword#2027!',
    });
    expect(resetRes.status).toBe(200);

    const listAAfterReset = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${a1New.accessToken}`);
    expect(listAAfterReset.status).toBe(401);
  });
});
