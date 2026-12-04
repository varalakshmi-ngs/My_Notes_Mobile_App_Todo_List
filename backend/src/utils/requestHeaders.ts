import { ApiError } from './ApiError.js';

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export function parseIdempotencyKeyHeader(
  rawHeader: string | string[] | undefined,
): string | undefined {
  if (rawHeader === undefined) {
    return undefined;
  }
  const value = (Array.isArray(rawHeader) ? rawHeader[0] : rawHeader)?.trim();
  if (value === undefined || value.length === 0 || !IDEMPOTENCY_KEY_PATTERN.test(value)) {
    throw new ApiError(400, 'Invalid Idempotency-Key header', 'VALIDATION_ERROR', [
      {
        field: 'headers.idempotency-key',
        message: 'Idempotency-Key must be 8-128 safe ASCII characters',
      },
    ]);
  }
  return value;
}

export function parseOptionalIfMatchVersion(
  rawHeader: string | string[] | undefined,
): number | undefined {
  if (rawHeader === undefined) {
    return undefined;
  }
  const raw = (Array.isArray(rawHeader) ? rawHeader[0] : rawHeader)?.trim();
  if (raw === undefined || raw.length === 0) {
    throw new ApiError(400, 'Invalid If-Match header', 'VALIDATION_ERROR', [
      { field: 'headers.if-match', message: 'If-Match must be a positive integer version' },
    ]);
  }
  const stripped = raw.replace(/^W\//i, '').replace(/^"(.*)"$/, '$1');
  if (!/^\d+$/.test(stripped)) {
    throw new ApiError(400, 'Invalid If-Match header', 'VALIDATION_ERROR', [
      { field: 'headers.if-match', message: 'If-Match must be a positive integer version' },
    ]);
  }
  const parsed = Number.parseInt(stripped, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new ApiError(400, 'Invalid If-Match header', 'VALIDATION_ERROR', [
      { field: 'headers.if-match', message: 'If-Match must be a positive integer version' },
    ]);
  }
  return parsed;
}
