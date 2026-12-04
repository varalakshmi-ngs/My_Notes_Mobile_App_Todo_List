import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import { createLogger } from '../../src/utils/logger.js';

describe('security headers and boundary hardening', () => {
  it('sets Helmet headers, removes x-powered-by, and neutralizes unsafe request IDs', async () => {
    const env = parseEnv({
      NODE_ENV: 'production',
      PORT: '5000',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/nuhvin_sec_test',
      CORS_ORIGIN: 'https://todo.nuhvin.example',
      JWT_ACCESS_SECRET: 'test-only-security-headers-secret-32-chars',
      LOG_LEVEL: 'silent',
    });

    const app = createApp({
      env,
      logger: createLogger('silent'),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
    });

    const res = await request(app)
      .get('/health/live')
      .set('X-Request-Id', '<script>alert(1)</script>');

    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });
});
