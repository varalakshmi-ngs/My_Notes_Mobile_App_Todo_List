import { Writable } from 'node:stream';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import { validateOpenApiSpec } from '../../src/docs/validateOpenApi.js';
import { validate } from '../../src/middleware/validate.js';
import type { ApiErrorEnvelope } from '../../src/utils/ApiError.js';
import { createLogger } from '../../src/utils/logger.js';

function createTestEnv(overrides: Record<string, string | undefined> = {}) {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/nuhvin_test',
    CORS_ORIGIN: 'https://allowed.nuhvin.example,http://localhost:8081',
    JWT_ACCESS_SECRET: 'test-only-http-boundary-secret-32-chars-min',
    BODY_LIMIT: '1kb',
    RATE_LIMIT_MAX: '5',
    RATE_LIMIT_WINDOW_MS: '60000',
    ...overrides,
  });
}

describe('HTTP boundaries and OpenAPI 3.1 contract', () => {
  it('validates the OpenAPI 3.1 specification', async () => {
    const info = await validateOpenApiSpec();
    expect(info.openapi).toBe('3.1.0');
    expect(info.title).toContain('Nuhvin');
  });

  it('serves /health/live, /health/ready, and /api/v1 matching the contract', async () => {
    let dbReady = true;
    let draining = false;

    const app = createApp({
      env: createTestEnv(),
      logger: createLogger('silent'),
      isDraining: () => draining,
      checkDatabaseReady: () => Promise.resolve(dbReady),
    });

    const liveRes = await request(app).get('/health/live').set('X-Request-Id', 'req-live-0001');
    expect(liveRes.status).toBe(200);
    expect(liveRes.headers['x-request-id']).toBe('req-live-0001');
    expect(liveRes.body).toEqual({
      success: true,
      message: 'Service is live',
      data: {
        status: 'live',
        uptimeSeconds: expect.any(Number) as unknown,
      },
    });

    const readyRes = await request(app).get('/health/ready');
    expect(readyRes.status).toBe(200);
    expect(readyRes.body).toEqual({
      success: true,
      message: 'Service is ready',
      data: { status: 'ready' },
    });

    const v1Res = await request(app).get('/api/v1');
    expect(v1Res.status).toBe(200);
    expect(v1Res.body).toEqual({
      success: true,
      message: 'Nuhvin To-Do API v1 boundary is active',
      data: { version: 'v1', phase: 'phase4-reminders' },
    });

    // Simulate dependency loss while process remains live
    dbReady = false;
    const liveWhileDown = await request(app).get('/health/live');
    expect(liveWhileDown.status).toBe(200);

    const readyWhileDown = await request(app)
      .get('/health/ready')
      .set('X-Request-Id', 'req-ready-down-01');
    expect(readyWhileDown.status).toBe(503);
    expect(readyWhileDown.body).toEqual({
      success: false,
      message: 'Service is not ready',
      error: { code: 'SERVICE_UNAVAILABLE' },
      requestId: 'req-ready-down-01',
    });
    expect(JSON.stringify(readyWhileDown.body)).not.toContain('mongodb');

    // Simulate recovery
    dbReady = true;
    const recoveredRes = await request(app).get('/health/ready');
    expect(recoveredRes.status).toBe(200);

    // Simulate draining
    draining = true;
    const drainingRes = await request(app).get('/health/ready');
    expect(drainingRes.status).toBe(503);
  });

  it('enforces exact CORS origins while permitting native originless requests', async () => {
    const app = createApp({
      env: createTestEnv(),
      logger: createLogger('silent'),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
    });

    const allowedRes = await request(app)
      .get('/api/v1')
      .set('Origin', 'https://allowed.nuhvin.example');
    expect(allowedRes.status).toBe(200);
    expect(allowedRes.headers['access-control-allow-origin']).toBe(
      'https://allowed.nuhvin.example',
    );

    const preflightRes = await request(app)
      .options('/api/v1')
      .set('Origin', 'https://allowed.nuhvin.example')
      .set('Access-Control-Request-Method', 'GET');
    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers['access-control-allow-origin']).toBe(
      'https://allowed.nuhvin.example',
    );

    const rejectedRes = await request(app)
      .get('/api/v1')
      .set('Origin', 'https://evil.example.com')
      .set('X-Request-Id', 'req-cors-deny-01');
    expect(rejectedRes.status).toBe(403);
    expect(rejectedRes.body).toEqual({
      success: false,
      message: 'Origin not allowed by CORS',
      error: { code: 'CORS_FORBIDDEN' },
      requestId: 'req-cors-deny-01',
    });

    const nativeRes = await request(app).get('/api/v1');
    expect(nativeRes.status).toBe(200);
  });

  it('normalizes malformed JSON, body limits, validation errors, 404s, and unexpected failures safely', async () => {
    const logLines: string[] = [];
    const sink = new Writable({
      write(chunk: Buffer | string, _encoding, callback) {
        logLines.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
        callback();
      },
    });

    const app = createApp({
      env: createTestEnv({ LOG_LEVEL: 'info', RATE_LIMIT_MAX: '50' }),
      logger: createLogger('info', sink),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
      extraApiRoutes(instance) {
        instance.post(
          '/api/v1/_test-validate',
          validate({
            body: z.object({ title: z.string().min(3) }),
          }),
          (_req, res) => {
            res.status(204).send();
          },
        );
        instance.get('/api/v1/_test-crash', () => {
          throw new Error('mongodb://admin:SentinelCrashPass@127.0.0.1:27017/secret');
        });
      },
    });

    // Invalid JSON
    const badJson = await request(app)
      .post('/api/v1/_test-validate')
      .set('Content-Type', 'application/json')
      .set('X-Request-Id', 'invalid id with spaces')
      .send('{"broken":');
    const badJsonBody = badJson.body as ApiErrorEnvelope;
    expect(badJson.status).toBe(400);
    expect(badJsonBody.error.code).toBe('INVALID_JSON');
    expect(badJsonBody.requestId).toBe(badJson.headers['x-request-id']);
    expect(badJsonBody.requestId).not.toContain('invalid id');

    // Oversized body (> 1kb)
    const oversized = await request(app)
      .post('/api/v1/_test-validate')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ title: 'x'.repeat(2048) }));
    const oversizedBody = oversized.body as ApiErrorEnvelope;
    expect(oversized.status).toBe(413);
    expect(oversizedBody.error.code).toBe('PAYLOAD_TOO_LARGE');

    // Validation error
    const validationErr = await request(app).post('/api/v1/_test-validate').send({ title: 'a' });
    const validationBody = validationErr.body as ApiErrorEnvelope;
    expect(validationErr.status).toBe(400);
    expect(validationBody.error.code).toBe('VALIDATION_ERROR');
    expect(validationBody.error.details?.[0]?.field).toBe('body.title');

    // 204 empty body on valid request
    const valid204 = await request(app)
      .post('/api/v1/_test-validate')
      .send({ title: 'valid title' });
    expect(valid204.status).toBe(204);
    expect(valid204.text).toBe('');

    // Unknown route -> 404
    const notFound = await request(app).get('/api/v1/does-not-exist');
    const notFoundBody = notFound.body as ApiErrorEnvelope;
    expect(notFound.status).toBe(404);
    expect(notFoundBody.error.code).toBe('NOT_FOUND');

    // Unexpected failure -> safe 500 response, sanitized server log, no query string in http log
    const crashRes = await request(app)
      .get('/api/v1/_test-crash?secretQuery=sentinelQueryVal')
      .set('Authorization', 'Bearer sentinelAuthHeaderToken');
    expect(crashRes.status).toBe(500);
    expect(crashRes.body).toEqual({
      success: false,
      message: 'Internal server error',
      error: { code: 'INTERNAL_ERROR' },
      requestId: expect.any(String) as unknown,
    });
    expect(JSON.stringify(crashRes.body)).not.toContain('SentinelCrashPass');

    const combinedLogs = logLines.join('\n');
    expect(combinedLogs).not.toContain('SentinelCrashPass');
    expect(combinedLogs).not.toContain('sentinelQueryVal');
    expect(combinedLogs).not.toContain('sentinelAuthHeaderToken');
    expect(combinedLogs).toContain('/api/v1/_test-crash');
  });

  it('throttles normal routes while leaving health probes unthrottled', async () => {
    const app = createApp({
      env: createTestEnv({ RATE_LIMIT_MAX: '2', RATE_LIMIT_WINDOW_MS: '60000' }),
      logger: createLogger('silent'),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
    });

    expect((await request(app).get('/api/v1')).status).toBe(200);
    expect((await request(app).get('/api/v1')).status).toBe(200);
    const throttled = await request(app).get('/api/v1');
    const throttledBody = throttled.body as ApiErrorEnvelope;
    expect(throttled.status).toBe(429);
    expect(throttledBody.error.code).toBe('RATE_LIMITED');

    // Health probes bypass rate limit
    for (let i = 0; i < 5; i += 1) {
      expect((await request(app).get('/health/live')).status).toBe(200);
      expect((await request(app).get('/health/ready')).status).toBe(200);
    }
  });

  it('keeps Swagger UI disabled unless enabled and gates it in production', async () => {
    const disabledApp = createApp({
      env: createTestEnv({ ENABLE_SWAGGER: 'false' }),
      logger: createLogger('silent'),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
    });
    const disabledRes = await request(disabledApp).get('/docs/openapi.json');
    expect(disabledRes.status).toBe(404);

    const prodGatedApp = createApp({
      env: createTestEnv({
        NODE_ENV: 'production',
        ENABLE_SWAGGER: 'true',
        SWAGGER_ACCESS_TOKEN: 'internal-docs-token-1234',
      }),
      logger: createLogger('silent'),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
    });
    expect((await request(prodGatedApp).get('/docs/openapi.json')).status).toBe(403);
    expect(
      (
        await request(prodGatedApp)
          .get('/docs/openapi.json')
          .set('X-Swagger-Token', 'internal-docs-token-1234')
      ).status,
    ).toBe(200);
  });
});
