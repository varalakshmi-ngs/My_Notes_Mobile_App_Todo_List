import type { NextFunction, Request, Response } from 'express';
import pino, { type DestinationStream, type Logger } from 'pino';

export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

const REDACTED = '[REDACTED]';

const REDACT_PATHS = [
  'authorization',
  'cookie',
  'password',
  'newPassword',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'resetToken',
  'recoveryToken',
  'resetCode',
  'tokenHash',
  'secret',
  'mongodbUri',
  'MONGODB_URI',
  'JWT_ACCESS_SECRET',
  'JWT_ACCESS_PREVIOUS_SECRETS',
  'SMTP_PASS',
  'swaggerAccessToken',
  'SWAGGER_ACCESS_TOKEN',
  'metricsAccessToken',
  'METRICS_ACCESS_TOKEN',
  'pushToken',
  'deviceToken',
  'fcmToken',
  'apnsToken',
  'redisUrl',
  'REDIS_URL',
  'fcmPrivateKey',
  'FCM_PRIVATE_KEY',
  '*.authorization',
  '*.cookie',
  '*.password',
  '*.newPassword',
  '*.passwordHash',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.resetToken',
  '*.recoveryToken',
  '*.resetCode',
  '*.tokenHash',
  '*.secret',
  '*.mongodbUri',
  '*.MONGODB_URI',
  '*.pushToken',
  '*.deviceToken',
  '*.fcmToken',
  '*.apnsToken',
  '*.redisUrl',
  '*.REDIS_URL',
  '*.fcmPrivateKey',
  '*.FCM_PRIVATE_KEY',
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-swagger-token"]',
  'headers.authorization',
  'headers.cookie',
];

const MONGODB_CREDENTIAL_PATTERN = /(mongodb(?:\+srv)?:\/\/)([^@\s/]+)@/gi;
const REDIS_CREDENTIAL_PATTERN = /(rediss?:\/\/)([^@\s/]+)@/gi;
const BEARER_PATTERN = /(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi;

export function sanitizeSensitiveText(value: string): string {
  return value
    .replace(MONGODB_CREDENTIAL_PATTERN, `$1${REDACTED}@`)
    .replace(REDIS_CREDENTIAL_PATTERN, `$1${REDACTED}@`)
    .replace(BEARER_PATTERN, `$1${REDACTED}`);
}

export function serializeSafeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    const base: Record<string, unknown> = {
      name: err.name,
      message: sanitizeSensitiveText(err.message),
    };
    if (err.stack !== undefined) {
      base.stack = sanitizeSensitiveText(err.stack);
    }
    const maybeCode = (err as { code?: unknown }).code;
    if (typeof maybeCode === 'string' || typeof maybeCode === 'number') {
      base.code = maybeCode;
    }
    return base;
  }
  if (typeof err === 'string') {
    return { message: sanitizeSensitiveText(err) };
  }
  return { message: 'Non-Error failure' };
}

export function createLogger(level: LogLevel, destination?: DestinationStream): Logger {
  const options: pino.LoggerOptions = {
    level,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level(label) {
        return { level: label };
      },
    },
    redact: {
      paths: REDACT_PATHS,
      censor: REDACTED,
    },
    serializers: {
      err: serializeSafeError,
      error: serializeSafeError,
    },
  };

  return destination !== undefined ? pino(options, destination) : pino(options);
}

export function createRequestLoggerMiddleware(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const startNs = process.hrtime.bigint();

    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      const status = res.statusCode;
      const isHealthRoute = req.path.startsWith('/health/');

      const payload = {
        requestId: req.requestId,
        method: req.method,
        path: req.path,
        status,
        durationMs: Math.round(durationMs * 100) / 100,
      };

      if (status >= 500) {
        logger.error(payload, 'http_request');
      } else if (status >= 400) {
        logger.warn(payload, 'http_request');
      } else if (isHealthRoute) {
        logger.debug(payload, 'http_request');
      } else {
        logger.info(payload, 'http_request');
      }
    });

    next();
  };
}
