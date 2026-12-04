import { describe, expect, it } from 'vitest';
import { EnvValidationError, parseEnv } from '../../src/config/env.js';

const TEST_JWT_SECRET = 'test-only-access-secret-minimum-32-chars-value';

describe('config/env parseEnv', () => {
  it('parses a valid development configuration with sensible defaults', () => {
    const env = parseEnv({
      NODE_ENV: 'development',
      PORT: '5000',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/nuhvin_todo_dev',
      CORS_ORIGIN: 'http://localhost:8081,http://10.0.2.2:8081',
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
    });

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(5000);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:8081', 'http://10.0.2.2:8081']);
    expect(env.ENABLE_SWAGGER).toBe(true);
    expect(env.LOG_LEVEL).toBe('debug');
    expect(env.TRUST_PROXY).toBe(false);
    expect(env.ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(30);
    expect(env.PASSWORD_RECOVERY_MODE).toBe('capture');
    expect(env.REMINDER_QUEUE_MODE).toBe('mongo_poll');
    expect(env.PUSH_DELIVERY_MODE).toBe('capture');
    expect(env.REMINDER_MAX_ATTEMPTS).toBe(5);
  });

  it('parses a valid production configuration and keeps Swagger and capture recovery disabled', () => {
    const env = parseEnv({
      NODE_ENV: 'production',
      PORT: '8080',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/nuhvin_todo',
      CORS_ORIGIN: 'https://app.nuhvin.example',
      TRUST_PROXY: '1',
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      REDIS_URL: 'rediss://default:secret@redis.example.net:6380',
    });

    expect(env.NODE_ENV).toBe('production');
    expect(env.PORT).toBe(8080);
    expect(env.ENABLE_SWAGGER).toBe(false);
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.TRUST_PROXY).toBe(1);
    expect(env.CORS_ORIGINS).toEqual(['https://app.nuhvin.example']);
    expect(env.PASSWORD_RECOVERY_MODE).toBe('disabled');
    expect(env.REMINDER_QUEUE_MODE).toBe('bullmq');
    expect(env.PUSH_DELIVERY_MODE).toBe('disabled');
    expect(env.RATE_LIMIT_STORE).toBe('redis');
    expect(env.ENABLE_METRICS).toBe(false);
  });

  it('fails cleanly when MONGODB_URI or JWT_ACCESS_SECRET is missing or invalid', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      }),
    ).toThrow(EnvValidationError);

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'postgres://localhost:5432/db',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      }),
    ).toThrow(EnvValidationError);

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
        JWT_ACCESS_SECRET: 'too-short',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('does not echo raw MongoDB or JWT secrets in validation error messages', () => {
    const secretSentinel = 'super-secret-mongo-pass-9988';
    try {
      parseEnv({
        NODE_ENV: 'production',
        PORT: 'invalid-port',
        MONGODB_URI: `mongodb://admin:${secretSentinel}@db.example.com:27017/todo`,
        CORS_ORIGIN: 'https://app.nuhvin.example',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      });
      expect.unreachable('Expected EnvValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(EnvValidationError);
      expect((err as Error).message).not.toContain(secretSentinel);
    }
  });

  it('rejects wildcard and malformed CORS origins, and requires CORS_ORIGIN in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
        CORS_ORIGIN: '*',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      }),
    ).toThrow(/Wildcard/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/test',
        CORS_ORIGIN: 'https://example.com/path',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      }),
    ).toThrow(/exact origins/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/prod',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('blocks public Swagger UI and capture recovery mode in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/prod',
        CORS_ORIGIN: 'https://app.nuhvin.example',
        ENABLE_SWAGGER: 'true',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      }),
    ).toThrow(/SWAGGER_ACCESS_TOKEN/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/prod',
        CORS_ORIGIN: 'https://app.nuhvin.example',
        PASSWORD_RECOVERY_MODE: 'capture',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
        REDIS_URL: 'redis://127.0.0.1:6379',
      }),
    ).toThrow(/PASSWORD_RECOVERY_MODE/);
  });

  it('validates Phase 4 reminder queue, Redis URL, and push delivery guards', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/prod',
        CORS_ORIGIN: 'https://app.nuhvin.example',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
        REMINDER_QUEUE_MODE: 'bullmq',
      }),
    ).toThrow(/REDIS_URL/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/prod',
        CORS_ORIGIN: 'https://app.nuhvin.example',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
        REDIS_URL: 'redis://127.0.0.1:6379',
        PUSH_DELIVERY_MODE: 'capture',
      }),
    ).toThrow(/PUSH_DELIVERY_MODE/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/dev',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
        PUSH_DELIVERY_MODE: 'fcm',
      }),
    ).toThrow(/FCM_PROJECT_ID/);
  });

  it('validates RATE_LIMIT_STORE and ENABLE_METRICS production guards', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/prod',
        CORS_ORIGIN: 'https://app.nuhvin.example',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
        RATE_LIMIT_STORE: 'redis',
      }),
    ).toThrow(/REDIS_URL/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/prod',
        CORS_ORIGIN: 'https://app.nuhvin.example',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
        ENABLE_METRICS: 'true',
      }),
    ).toThrow(/METRICS_ACCESS_TOKEN/);

    const validProdMetrics = parseEnv({
      NODE_ENV: 'production',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/prod',
      CORS_ORIGIN: 'https://app.nuhvin.example',
      JWT_ACCESS_SECRET: TEST_JWT_SECRET,
      ENABLE_METRICS: 'true',
      METRICS_ACCESS_TOKEN: 'metrics-access-token-16-chars',
    });
    expect(validProdMetrics.ENABLE_METRICS).toBe(true);
    expect(validProdMetrics.RATE_LIMIT_STORE).toBe('memory');
  });
});
