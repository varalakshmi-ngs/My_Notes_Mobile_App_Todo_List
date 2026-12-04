import { Writable } from 'node:stream';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import { RedisRateLimitStore } from '../../src/middleware/rateLimit.js';
import { createLogger } from '../../src/utils/logger.js';
import { AppMetricsRegistry } from '../../src/utils/metrics.js';

const TEST_JWT_SECRET = 'test-only-ops-readiness-secret-32-chars-min';

function createControllableRedisFake() {
  let healthy = true;
  const counters = new Map<string, { hits: number; expiresAt: number }>();

  const client = {
    get status() {
      return healthy ? 'ready' : 'reconnecting';
    },
    connect: () => (healthy ? Promise.resolve() : Promise.reject(new Error('ECONNREFUSED'))),
    eval: (_script: string, _numKeys: number, key: string, windowMsStr: string) => {
      if (!healthy) {
        return Promise.reject(new Error('Redis outage simulated'));
      }
      const now = Date.now();
      const windowMs = Number(windowMsStr);
      const current = counters.get(key);
      if (!current || current.expiresAt <= now) {
        counters.set(key, { hits: 1, expiresAt: now + windowMs });
        return Promise.resolve([1, windowMs]);
      }
      current.hits += 1;
      return Promise.resolve([current.hits, Math.max(1, current.expiresAt - now)]);
    },
    pipeline: () => {
      let targetKey = '';
      return {
        get(key: string) {
          targetKey = key;
          return this;
        },
        pttl() {
          return this;
        },
        exec: () => {
          if (!healthy) {
            return Promise.reject(new Error('Redis outage simulated'));
          }
          const entry = counters.get(targetKey);
          if (!entry || entry.expiresAt <= Date.now()) {
            return Promise.resolve([
              [null, null],
              [null, -2],
            ]);
          }
          return Promise.resolve([
            [null, String(entry.hits)],
            [null, Math.max(1, entry.expiresAt - Date.now())],
          ]);
        },
      };
    },
    decr: (key: string) => {
      if (!healthy) {
        return Promise.reject(new Error('Redis outage simulated'));
      }
      const entry = counters.get(key);
      if (entry && entry.hits > 0) {
        entry.hits -= 1;
      }
      return Promise.resolve(entry?.hits ?? 0);
    },
    del: (key: string) => {
      if (!healthy) {
        return Promise.reject(new Error('Redis outage simulated'));
      }
      counters.delete(key);
      return Promise.resolve(1);
    },
  };

  return {
    client: client as unknown as Redis,
    setHealthy(next: boolean) {
      healthy = next;
    },
    clear() {
      counters.clear();
    },
  };
}

describe('Phase 6 operational readiness controls', () => {
  it('renders Prometheus metrics and enforces production METRICS_ACCESS_TOKEN guard', async () => {
    const metricsRegistry = new AppMetricsRegistry();
    const env = parseEnv({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/nuhvin_ops_test',
      CORS_ORIGIN: 'https://app.nuhvin.example',
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      RATE_LIMIT_MAX: '2',
      RATE_LIMIT_WINDOW_MS: '60000',
      ENABLE_METRICS: 'true',
      METRICS_ACCESS_TOKEN: 'prod-metrics-secret-token-2026',
    });

    const app = createApp({
      env,
      logger: createLogger('silent'),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(false),
      metricsRegistry,
    });

    expect((await request(app).get('/metrics')).status).toBe(403);
    expect((await request(app).get('/api/v1')).status).toBe(200);
    expect((await request(app).get('/api/v1')).status).toBe(200);
    expect((await request(app).get('/api/v1')).status).toBe(429);

    const metricsRes = await request(app)
      .get('/metrics')
      .set('X-Metrics-Token', 'prod-metrics-secret-token-2026');

    expect(metricsRes.status).toBe(200);
    expect(metricsRes.headers['content-type']).toContain('text/plain');
    expect(metricsRes.text).toContain(
      'nuhvin_http_requests_total{method="GET",status_class="2xx"}',
    );
    expect(metricsRes.text).toContain('nuhvin_http_429_total 1');
    expect(metricsRes.text).toContain('nuhvin_http_request_duration_ms_bucket{le="+Inf"}');
    expect(metricsRes.text).toContain('nuhvin_db_ready 0');
  });

  it('bounds multi-instance login and password-reset rate limits across normal, Redis-outage fallback, and recovery', async () => {
    const fakeRedis = createControllableRedisFake();
    const logLines: string[] = [];
    const sink = new Writable({
      write(chunk: Buffer | string, _encoding, callback) {
        logLines.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
        callback();
      },
    });
    const logger = createLogger('info', sink);

    const env = parseEnv({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/nuhvin_rl_test',
      CORS_ORIGIN: 'https://app.nuhvin.example',
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      REDIS_URL: 'redis://127.0.0.1:6379',
      RATE_LIMIT_STORE: 'redis',
      RATE_LIMIT_MAX: '100',
      AUTH_RATE_LIMIT_WINDOW_MS: '60000',
      AUTH_LOGIN_RATE_LIMIT_MAX: '4',
      AUTH_RECOVERY_RATE_LIMIT_MAX: '4',
    });

    const appA = createApp({
      env,
      logger,
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
      rateLimitRedisClient: fakeRedis.client,
    });
    const appB = createApp({
      env,
      logger,
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
      rateLimitRedisClient: fakeRedis.client,
    });

    // 1. Normal state (Redis up): shared limit=4 across appA + appB
    // Invalid login payloads hit validation (400) after rate-limit middleware counts the attempt.
    expect((await request(appA).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appB).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appA).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appB).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appA).post('/api/v1/auth/login').send({})).status).toBe(429);

    // Same shared behavior on password-reset route
    expect((await request(appA).post('/api/v1/auth/forgot-password').send({})).status).toBe(400);
    expect((await request(appB).post('/api/v1/auth/forgot-password').send({})).status).toBe(400);
    expect((await request(appA).post('/api/v1/auth/forgot-password').send({})).status).toBe(400);
    expect((await request(appB).post('/api/v1/auth/forgot-password').send({})).status).toBe(400);
    expect((await request(appB).post('/api/v1/auth/forgot-password').send({})).status).toBe(429);

    // 2. Controlled Redis outage: tightened fallbackHitWeight=2 caps each instance at ceil(4/2)=2 (4 total, not 8)
    fakeRedis.setHealthy(false);
    expect((await request(appA).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appA).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appA).post('/api/v1/auth/login').send({})).status).toBe(429);
    expect((await request(appB).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appB).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appB).post('/api/v1/auth/login').send({})).status).toBe(429);

    expect((await request(appA).post('/api/v1/auth/forgot-password').send({})).status).toBe(400);
    expect((await request(appA).post('/api/v1/auth/forgot-password').send({})).status).toBe(400);
    expect((await request(appA).post('/api/v1/auth/forgot-password').send({})).status).toBe(429);

    // 3. Redis recovery: clear expired/old keys, restore Redis, confirm shared counting + recovery log
    fakeRedis.clear();
    fakeRedis.setHealthy(true);
    expect((await request(appA).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appB).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appA).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appB).post('/api/v1/auth/login').send({})).status).toBe(400);
    expect((await request(appA).post('/api/v1/auth/login').send({})).status).toBe(429);

    const events = logLines
      .join('')
      .split('\n')
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(
      events.some((e) => e.event === 'rate_limit.redis_fallback' && e.fallbackHitWeight === 2),
    ).toBe(true);
    expect(events.some((e) => e.event === 'rate_limit.redis_recovered')).toBe(true);

    // Also verify resetKey under outage clears fallback state cleanly
    fakeRedis.setHealthy(false);
    const unitStore = new RedisRateLimitStore(
      fakeRedis.client,
      'nuhvin:rl:unit:',
      undefined,
      50,
      2,
    );
    unitStore.init({ windowMs: 60_000 } as never);
    const hit = await unitStore.increment('127.0.0.1');
    expect(hit.totalHits).toBe(2);
    await unitStore.resetKey('127.0.0.1');
    expect(await unitStore.get('127.0.0.1')).toBeUndefined();
    unitStore.shutdown();
  });
});
