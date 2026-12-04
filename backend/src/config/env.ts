import dotenv from 'dotenv';
import { z } from 'zod';
import type { LogLevel } from '../utils/logger.js';

export type NodeEnvironment = 'development' | 'test' | 'production';
export type TrustProxySetting = boolean | number;
export type PasswordRecoveryMode = 'capture' | 'smtp' | 'disabled';
export type ReminderQueueMode = 'bullmq' | 'mongo_poll' | 'disabled';
export type PushDeliveryMode = 'capture' | 'fcm' | 'disabled';
export type RateLimitStoreMode = 'memory' | 'redis';

export interface AppEnv {
  NODE_ENV: NodeEnvironment;
  PORT: number;
  MONGODB_URI: string;
  CORS_ORIGINS: string[];
  LOG_LEVEL: LogLevel;
  TRUST_PROXY: TrustProxySetting;
  BODY_LIMIT: string;
  RATE_LIMIT_STORE: RateLimitStoreMode;
  RATE_LIMIT_WINDOW_MS: number;
  RATE_LIMIT_MAX: number;
  AUTH_RATE_LIMIT_WINDOW_MS: number;
  AUTH_LOGIN_RATE_LIMIT_MAX: number;
  AUTH_REGISTER_RATE_LIMIT_MAX: number;
  AUTH_REFRESH_RATE_LIMIT_MAX: number;
  AUTH_RECOVERY_RATE_LIMIT_MAX: number;
  DB_CONNECT_TIMEOUT_MS: number;
  DB_HEALTH_TIMEOUT_MS: number;
  SHUTDOWN_TIMEOUT_MS: number;
  ENABLE_SWAGGER: boolean;
  SWAGGER_ACCESS_TOKEN: string | undefined;
  ENABLE_METRICS: boolean;
  METRICS_ACCESS_TOKEN: string | undefined;
  JWT_ACCESS_SECRET: string;
  JWT_ACCESS_PREVIOUS_SECRETS: string[];
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  ACCESS_TOKEN_TTL: string;
  ACCESS_TOKEN_TTL_SECONDS: number;
  REFRESH_TOKEN_TTL_DAYS: number;
  PASSWORD_RESET_TTL_MINUTES: number;
  PASSWORD_RECOVERY_MODE: PasswordRecoveryMode;
  SMTP_HOST: string | undefined;
  SMTP_PORT: number;
  SMTP_SECURE: boolean;
  SMTP_USER: string | undefined;
  SMTP_PASS: string | undefined;
  SMTP_FROM: string | undefined;
  REMINDER_QUEUE_MODE: ReminderQueueMode;
  REDIS_URL: string | undefined;
  PUSH_DELIVERY_MODE: PushDeliveryMode;
  FCM_PROJECT_ID: string | undefined;
  FCM_CLIENT_EMAIL: string | undefined;
  FCM_PRIVATE_KEY: string | undefined;
  REMINDER_MAX_ATTEMPTS: number;
  REMINDER_BASE_BACKOFF_MS: number;
  REMINDER_MAX_BACKOFF_MS: number;
  REMINDER_JITTER_MAX_MS: number;
  REMINDER_LEASE_DURATION_MS: number;
  REMINDER_POLL_INTERVAL_MS: number;
  REMINDER_MISSED_WINDOW_HOURS: number;
  REMINDER_WORKER_CONCURRENCY: number;
  REMINDER_RETENTION_DAYS: number;
}

const DEFAULT_DEV_CORS_ORIGINS = 'http://localhost:8081,http://10.0.2.2:8081,http://localhost:3000';

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
const RECOVERY_MODES = ['capture', 'smtp', 'disabled'] as const;
const REMINDER_QUEUE_MODES = ['bullmq', 'mongo_poll', 'disabled'] as const;
const PUSH_DELIVERY_MODES = ['capture', 'fcm', 'disabled'] as const;
const RATE_LIMIT_STORES = ['memory', 'redis'] as const;

function parseCorsOrigins(raw: string): string[] {
  const parts = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  const normalized: string[] = [];
  for (const origin of parts) {
    if (origin === '*') {
      throw new Error('Wildcard "*" is not allowed in CORS_ORIGIN');
    }
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`Invalid origin URL in CORS_ORIGIN: ${origin}`);
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`CORS_ORIGIN must use http or https scheme: ${origin}`);
    }
    if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
      throw new Error(`CORS_ORIGIN entries must be exact origins without path or query: ${origin}`);
    }
    if (parsed.username !== '' || parsed.password !== '') {
      throw new Error(`CORS_ORIGIN entries must not contain credentials: ${origin}`);
    }
    normalized.push(parsed.origin);
  }
  return Array.from(new Set(normalized));
}

function parseTrustProxy(raw: string | undefined): TrustProxySetting {
  if (raw === undefined || raw.trim() === '' || raw.trim().toLowerCase() === 'false') {
    return false;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (/^\d+$/.test(normalized)) {
    const hops = Number.parseInt(normalized, 10);
    if (hops >= 0 && hops <= 10) {
      return hops;
    }
  }
  throw new Error('TRUST_PROXY must be "false", "true", or an integer hop count (0-10)');
}

function parseBooleanFlag(
  raw: string | undefined,
  defaultValue: boolean,
  fieldName: string,
): boolean {
  if (raw === undefined || raw.trim() === '') {
    return defaultValue;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }
  throw new Error(`${fieldName} must be "true" or "false"`);
}

export function parseDurationToSeconds(raw: string): number {
  const match = /^(\d+)(s|m|h|d)$/.exec(raw.trim().toLowerCase());
  if (match === null) {
    throw new Error('Must be a duration like 300s, 15m, or 1h');
  }
  const amount = Number.parseInt(match[1] ?? '0', 10);
  const unit = match[2];
  const multiplier = unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : 86400;
  const seconds = amount * multiplier;
  if (seconds < 30 || seconds > 86_400) {
    throw new Error('Access token TTL must be between 30s and 24h');
  }
  return seconds;
}

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z
    .string({ error: 'MONGODB_URI is required' })
    .trim()
    .min(1, 'MONGODB_URI is required')
    .regex(/^mongodb(\+srv)?:\/\//, 'MONGODB_URI must start with mongodb:// or mongodb+srv://'),
  CORS_ORIGIN: z.string().optional(),
  LOG_LEVEL: z.enum(LOG_LEVELS).optional(),
  TRUST_PROXY: z.string().optional(),
  BODY_LIMIT: z
    .string()
    .trim()
    .regex(/^\d+(b|kb|mb)$/i, 'BODY_LIMIT must look like 100kb or 1mb')
    .default('100kb'),
  RATE_LIMIT_STORE: z.enum(RATE_LIMIT_STORES).optional(),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(86_400_000).default(900_000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100_000).optional(),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(86_400_000).default(900_000),
  AUTH_LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).optional(),
  AUTH_REGISTER_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).optional(),
  AUTH_REFRESH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).optional(),
  AUTH_RECOVERY_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).optional(),
  DB_CONNECT_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(5000),
  DB_HEALTH_TIMEOUT_MS: z.coerce.number().int().min(100).max(15_000).default(1500),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
  ENABLE_SWAGGER: z.string().optional(),
  SWAGGER_ACCESS_TOKEN: z.string().trim().optional(),
  ENABLE_METRICS: z.string().optional(),
  METRICS_ACCESS_TOKEN: z.string().trim().optional(),
  JWT_ACCESS_SECRET: z
    .string({ error: 'JWT_ACCESS_SECRET is required' })
    .trim()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_PREVIOUS_SECRETS: z.string().optional(),
  JWT_ISSUER: z.string().trim().min(1).default('nuhvin-todo-api'),
  JWT_AUDIENCE: z.string().trim().min(1).default('nuhvin-todo-mobile'),
  ACCESS_TOKEN_TTL: z.string().trim().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(60).default(15),
  PASSWORD_RECOVERY_MODE: z.enum(RECOVERY_MODES).optional(),
  SMTP_HOST: z.string().trim().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z.string().optional(),
  SMTP_USER: z.string().trim().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().trim().optional(),
  REMINDER_QUEUE_MODE: z.enum(REMINDER_QUEUE_MODES).optional(),
  REDIS_URL: z.string().trim().optional(),
  PUSH_DELIVERY_MODE: z.enum(PUSH_DELIVERY_MODES).optional(),
  FCM_PROJECT_ID: z.string().trim().optional(),
  FCM_CLIENT_EMAIL: z.string().trim().optional(),
  FCM_PRIVATE_KEY: z.string().optional(),
  REMINDER_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
  REMINDER_BASE_BACKOFF_MS: z.coerce.number().int().min(100).max(300_000).default(15_000),
  REMINDER_MAX_BACKOFF_MS: z.coerce.number().int().min(1000).max(86_400_000).default(900_000),
  REMINDER_JITTER_MAX_MS: z.coerce.number().int().min(0).max(60_000).default(5_000),
  REMINDER_LEASE_DURATION_MS: z.coerce.number().int().min(1000).max(600_000).default(60_000),
  REMINDER_POLL_INTERVAL_MS: z.coerce.number().int().min(250).max(300_000).default(15_000),
  REMINDER_MISSED_WINDOW_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  REMINDER_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  REMINDER_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
});

export class EnvValidationError extends Error {
  public readonly fields: string[];

  constructor(fields: string[]) {
    super(`Environment configuration validation failed for: ${fields.join('; ')}`);
    this.name = 'EnvValidationError';
    this.fields = fields;
  }
}

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const parsed = rawEnvSchema.safeParse(raw);
  const errors: string[] = [];

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.length > 0 ? issue.path.join('.') : 'env';
      errors.push(`${path}: ${issue.message}`);
    }
    throw new EnvValidationError(errors);
  }

  const data = parsed.data;
  const isProd = data.NODE_ENV === 'production';

  let corsOrigins: string[] = [];
  const rawCors = data.CORS_ORIGIN?.trim();
  if (rawCors === undefined || rawCors === '') {
    if (isProd) {
      errors.push('CORS_ORIGIN: CORS_ORIGIN is required in production');
    } else {
      corsOrigins = parseCorsOrigins(DEFAULT_DEV_CORS_ORIGINS);
    }
  } else {
    try {
      corsOrigins = parseCorsOrigins(rawCors);
      if (isProd && corsOrigins.length === 0) {
        errors.push('CORS_ORIGIN: at least one explicit origin is required in production');
      }
    } catch (err) {
      errors.push(`CORS_ORIGIN: ${err instanceof Error ? err.message : 'invalid value'}`);
    }
  }

  let trustProxy: TrustProxySetting = false;
  try {
    trustProxy = parseTrustProxy(data.TRUST_PROXY);
  } catch (err) {
    errors.push(`TRUST_PROXY: ${err instanceof Error ? err.message : 'invalid value'}`);
  }

  let enableSwagger = false;
  try {
    enableSwagger = parseBooleanFlag(
      data.ENABLE_SWAGGER,
      data.NODE_ENV === 'development',
      'ENABLE_SWAGGER',
    );
  } catch (err) {
    errors.push(`ENABLE_SWAGGER: ${err instanceof Error ? err.message : 'invalid value'}`);
  }

  let smtpSecure = false;
  try {
    smtpSecure = parseBooleanFlag(data.SMTP_SECURE, false, 'SMTP_SECURE');
  } catch (err) {
    errors.push(`SMTP_SECURE: ${err instanceof Error ? err.message : 'invalid value'}`);
  }

  let accessTokenTtlSeconds = 900;
  try {
    accessTokenTtlSeconds = parseDurationToSeconds(data.ACCESS_TOKEN_TTL);
  } catch (err) {
    errors.push(`ACCESS_TOKEN_TTL: ${err instanceof Error ? err.message : 'invalid value'}`);
  }

  const previousSecrets = (data.JWT_ACCESS_PREVIOUS_SECRETS ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  for (const prevSecret of previousSecrets) {
    if (prevSecret.length < 32) {
      errors.push('JWT_ACCESS_PREVIOUS_SECRETS: each secret must be at least 32 characters');
      break;
    }
  }

  const swaggerToken =
    data.SWAGGER_ACCESS_TOKEN !== undefined && data.SWAGGER_ACCESS_TOKEN.length > 0
      ? data.SWAGGER_ACCESS_TOKEN
      : undefined;

  if (isProd && enableSwagger && (swaggerToken === undefined || swaggerToken.length < 16)) {
    errors.push(
      'SWAGGER_ACCESS_TOKEN: must be at least 16 characters when ENABLE_SWAGGER=true in production',
    );
  }

  let enableMetrics = false;
  try {
    enableMetrics = parseBooleanFlag(data.ENABLE_METRICS, false, 'ENABLE_METRICS');
  } catch (err) {
    errors.push(`ENABLE_METRICS: ${err instanceof Error ? err.message : 'invalid value'}`);
  }

  const metricsToken =
    data.METRICS_ACCESS_TOKEN !== undefined && data.METRICS_ACCESS_TOKEN.length > 0
      ? data.METRICS_ACCESS_TOKEN
      : undefined;

  if (isProd && enableMetrics && (metricsToken === undefined || metricsToken.length < 16)) {
    errors.push(
      'METRICS_ACCESS_TOKEN: must be at least 16 characters when ENABLE_METRICS=true in production',
    );
  }

  const recoveryMode: PasswordRecoveryMode =
    data.PASSWORD_RECOVERY_MODE ?? (isProd ? 'disabled' : 'capture');

  if (isProd && recoveryMode === 'capture') {
    errors.push('PASSWORD_RECOVERY_MODE: "capture" mode is not allowed in production');
  }

  const smtpHost = data.SMTP_HOST && data.SMTP_HOST.length > 0 ? data.SMTP_HOST : undefined;
  const smtpFrom = data.SMTP_FROM && data.SMTP_FROM.length > 0 ? data.SMTP_FROM : undefined;
  const smtpUser = data.SMTP_USER && data.SMTP_USER.length > 0 ? data.SMTP_USER : undefined;
  const smtpPass = data.SMTP_PASS && data.SMTP_PASS.length > 0 ? data.SMTP_PASS : undefined;

  if (recoveryMode === 'smtp' && (smtpHost === undefined || smtpFrom === undefined)) {
    errors.push('SMTP_HOST and SMTP_FROM are required when PASSWORD_RECOVERY_MODE=smtp');
  }

  const redisUrl =
    data.REDIS_URL !== undefined && data.REDIS_URL.length > 0 ? data.REDIS_URL : undefined;

  if (redisUrl !== undefined && !/^rediss?:\/\//i.test(redisUrl)) {
    errors.push('REDIS_URL: must start with redis:// or rediss://');
  }

  const rateLimitStore: RateLimitStoreMode =
    data.RATE_LIMIT_STORE ?? (isProd && redisUrl !== undefined ? 'redis' : 'memory');

  if (rateLimitStore === 'redis' && redisUrl === undefined) {
    errors.push('REDIS_URL is required when RATE_LIMIT_STORE=redis');
  }

  const reminderQueueMode: ReminderQueueMode =
    data.REMINDER_QUEUE_MODE ??
    (redisUrl !== undefined ? 'bullmq' : isProd ? 'disabled' : 'mongo_poll');

  if (reminderQueueMode === 'bullmq' && redisUrl === undefined) {
    errors.push('REDIS_URL is required when REMINDER_QUEUE_MODE=bullmq');
  }

  const pushDeliveryMode: PushDeliveryMode =
    data.PUSH_DELIVERY_MODE ?? (isProd ? 'disabled' : 'capture');

  if (isProd && pushDeliveryMode === 'capture') {
    errors.push('PUSH_DELIVERY_MODE: "capture" mode is not allowed in production');
  }

  const fcmProjectId =
    data.FCM_PROJECT_ID !== undefined && data.FCM_PROJECT_ID.length > 0
      ? data.FCM_PROJECT_ID
      : undefined;
  const fcmClientEmail =
    data.FCM_CLIENT_EMAIL !== undefined && data.FCM_CLIENT_EMAIL.length > 0
      ? data.FCM_CLIENT_EMAIL
      : undefined;
  const fcmPrivateKey =
    data.FCM_PRIVATE_KEY !== undefined && data.FCM_PRIVATE_KEY.length > 0
      ? data.FCM_PRIVATE_KEY
      : undefined;

  if (
    pushDeliveryMode === 'fcm' &&
    (fcmProjectId === undefined || fcmClientEmail === undefined || fcmPrivateKey === undefined)
  ) {
    errors.push(
      'FCM_PROJECT_ID, FCM_CLIENT_EMAIL, and FCM_PRIVATE_KEY are required when PUSH_DELIVERY_MODE=fcm',
    );
  }

  if (data.REMINDER_MAX_BACKOFF_MS < data.REMINDER_BASE_BACKOFF_MS) {
    errors.push(
      'REMINDER_MAX_BACKOFF_MS must be greater than or equal to REMINDER_BASE_BACKOFF_MS',
    );
  }

  if (errors.length > 0) {
    throw new EnvValidationError(errors);
  }

  const defaultLogLevel: LogLevel =
    data.NODE_ENV === 'production' ? 'info' : data.NODE_ENV === 'test' ? 'silent' : 'debug';

  return {
    NODE_ENV: data.NODE_ENV,
    PORT: data.PORT,
    MONGODB_URI: data.MONGODB_URI,
    CORS_ORIGINS: corsOrigins,
    LOG_LEVEL: data.LOG_LEVEL ?? defaultLogLevel,
    TRUST_PROXY: trustProxy,
    BODY_LIMIT: data.BODY_LIMIT,
    RATE_LIMIT_STORE: rateLimitStore,
    RATE_LIMIT_WINDOW_MS: data.RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_MAX: data.RATE_LIMIT_MAX ?? (data.NODE_ENV === 'development' ? 100_000 : 100),
    AUTH_RATE_LIMIT_WINDOW_MS: data.AUTH_RATE_LIMIT_WINDOW_MS,
    AUTH_LOGIN_RATE_LIMIT_MAX:
      data.AUTH_LOGIN_RATE_LIMIT_MAX ?? (data.NODE_ENV === 'development' ? 100 : 10),
    AUTH_REGISTER_RATE_LIMIT_MAX:
      data.AUTH_REGISTER_RATE_LIMIT_MAX ?? (data.NODE_ENV === 'development' ? 100 : 10),
    AUTH_REFRESH_RATE_LIMIT_MAX:
      data.AUTH_REFRESH_RATE_LIMIT_MAX ?? (data.NODE_ENV === 'development' ? 200 : 30),
    AUTH_RECOVERY_RATE_LIMIT_MAX:
      data.AUTH_RECOVERY_RATE_LIMIT_MAX ?? (data.NODE_ENV === 'development' ? 50 : 5),
    DB_CONNECT_TIMEOUT_MS: data.DB_CONNECT_TIMEOUT_MS,
    DB_HEALTH_TIMEOUT_MS: data.DB_HEALTH_TIMEOUT_MS,
    SHUTDOWN_TIMEOUT_MS: data.SHUTDOWN_TIMEOUT_MS,
    ENABLE_SWAGGER: enableSwagger,
    SWAGGER_ACCESS_TOKEN: swaggerToken,
    ENABLE_METRICS: enableMetrics,
    METRICS_ACCESS_TOKEN: metricsToken,
    JWT_ACCESS_SECRET: data.JWT_ACCESS_SECRET,
    JWT_ACCESS_PREVIOUS_SECRETS: previousSecrets,
    JWT_ISSUER: data.JWT_ISSUER,
    JWT_AUDIENCE: data.JWT_AUDIENCE,
    ACCESS_TOKEN_TTL: data.ACCESS_TOKEN_TTL,
    ACCESS_TOKEN_TTL_SECONDS: accessTokenTtlSeconds,
    REFRESH_TOKEN_TTL_DAYS: data.REFRESH_TOKEN_TTL_DAYS,
    PASSWORD_RESET_TTL_MINUTES: data.PASSWORD_RESET_TTL_MINUTES,
    PASSWORD_RECOVERY_MODE: recoveryMode,
    SMTP_HOST: smtpHost,
    SMTP_PORT: data.SMTP_PORT,
    SMTP_SECURE: smtpSecure,
    SMTP_USER: smtpUser,
    SMTP_PASS: smtpPass,
    SMTP_FROM: smtpFrom,
    REMINDER_QUEUE_MODE: reminderQueueMode,
    REDIS_URL: redisUrl,
    PUSH_DELIVERY_MODE: pushDeliveryMode,
    FCM_PROJECT_ID: fcmProjectId,
    FCM_CLIENT_EMAIL: fcmClientEmail,
    FCM_PRIVATE_KEY: fcmPrivateKey,
    REMINDER_MAX_ATTEMPTS: data.REMINDER_MAX_ATTEMPTS,
    REMINDER_BASE_BACKOFF_MS: data.REMINDER_BASE_BACKOFF_MS,
    REMINDER_MAX_BACKOFF_MS: data.REMINDER_MAX_BACKOFF_MS,
    REMINDER_JITTER_MAX_MS: data.REMINDER_JITTER_MAX_MS,
    REMINDER_LEASE_DURATION_MS: data.REMINDER_LEASE_DURATION_MS,
    REMINDER_POLL_INTERVAL_MS: data.REMINDER_POLL_INTERVAL_MS,
    REMINDER_MISSED_WINDOW_HOURS: data.REMINDER_MISSED_WINDOW_HOURS,
    REMINDER_WORKER_CONCURRENCY: data.REMINDER_WORKER_CONCURRENCY,
    REMINDER_RETENTION_DAYS: data.REMINDER_RETENTION_DAYS,
  };
}

export function loadEnv(): AppEnv {
  dotenv.config({ quiet: true });
  try {
    return parseEnv(process.env);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid environment configuration';
    process.stderr.write(`[startup-error] ${message}\n`);
    process.exit(1);
  }
}
