import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { resolveRequestId } from '../../src/middleware/requestId.js';
import { ApiError } from '../../src/utils/ApiError.js';
import { createLogger, sanitizeSensitiveText } from '../../src/utils/logger.js';

describe('requestId and log redaction', () => {
  it('accepts valid inbound correlation IDs and replaces unsafe values', () => {
    expect(resolveRequestId('req-smoke-001')).toBe('req-smoke-001');
    expect(resolveRequestId('short')).not.toBe('short');
    expect(resolveRequestId('bad\r\nid-value')).not.toBe('bad\r\nid-value');
    expect(resolveRequestId(undefined)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('sanitizes MongoDB credentials, Redis credentials, and bearer tokens in strings', () => {
    const raw =
      'Failed connecting to mongodb+srv://svc_user:SentinelPass123!@cluster0.example.net/db and rediss://default:RedisSecret99@cache.example.net:6380 with Bearer eyJhbGciOiJIUzI1NiJ9.abc';
    const sanitized = sanitizeSensitiveText(raw);

    expect(sanitized).not.toContain('SentinelPass123!');
    expect(sanitized).not.toContain('svc_user');
    expect(sanitized).not.toContain('RedisSecret99');
    expect(sanitized).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(sanitized).toContain('mongodb+srv://[REDACTED]@cluster0.example.net/db');
    expect(sanitized).toContain('rediss://[REDACTED]@cache.example.net:6380');
    expect(sanitized).toContain('Bearer [REDACTED]');
  });

  it('redacts sensitive fields in structured JSON logs', () => {
    const chunks: string[] = [];
    const sink = new Writable({
      write(chunk: Buffer | string, _encoding, callback) {
        chunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
        callback();
      },
    });

    const logger = createLogger('info', sink);
    logger.info(
      {
        requestId: 'req-log-test-01',
        authorization: 'Bearer sentinel-jwt-value',
        cookie: 'refresh=sentinel-cookie',
        password: 'sentinel-password',
        resetCode: '998877',
        mongodbUri: 'mongodb://user:sentinel@127.0.0.1:27017/db',
        safeField: 'visible',
      },
      'redaction_check',
    );

    const parsed = JSON.parse(chunks.join('')) as Record<string, unknown>;
    expect(parsed.level).toBe('info');
    expect(parsed.requestId).toBe('req-log-test-01');
    expect(parsed.safeField).toBe('visible');
    expect(parsed.authorization).toBe('[REDACTED]');
    expect(parsed.cookie).toBe('[REDACTED]');
    expect(parsed.password).toBe('[REDACTED]');
    expect(parsed.resetCode).toBe('[REDACTED]');
    expect(parsed.mongodbUri).toBe('[REDACTED]');
  });

  it('preserves operational metadata on ApiError', () => {
    const err = new ApiError(400, 'Bad payload', 'VALIDATION_ERROR', [
      { field: 'body.title', message: 'Required' },
    ]);
    expect(err.statusCode).toBe(400);
    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.details).toEqual([{ field: 'body.title', message: 'Required' }]);
    expect(err.isOperational).toBe(true);
  });
});
