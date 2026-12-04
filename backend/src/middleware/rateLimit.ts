import type { RequestHandler } from 'express';
import rateLimit, {
  MemoryStore,
  type ClientRateLimitInfo,
  type Options as RateLimitLibOptions,
  type Store,
} from 'express-rate-limit';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { AppEnv } from '../config/env.js';
import { sendError } from '../utils/ApiError.js';

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  skipHealth?: boolean;
  store?: Store;
}

const REDIS_INCREMENT_SCRIPT = `
local hits = redis.call("INCR", KEYS[1])
if hits == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  return { hits, tonumber(ARGV[1]) }
end
local pttl = redis.call("PTTL", KEYS[1])
if pttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  pttl = tonumber(ARGV[1])
end
return { hits, pttl }
`;

function withBoundedTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    timer.unref();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

export function createRedisRateLimitClient(redisUrl: string, logger: Logger): Redis {
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    enableReadyCheck: true,
    enableOfflineQueue: false,
    connectTimeout: 1000,
    lazyConnect: true,
    retryStrategy(times) {
      return Math.min(times * 500, 5000);
    },
  });

  client.on('error', (err) => {
    logger.warn({ component: 'rate_limit_redis', err }, 'Rate-limit Redis client error');
  });

  return client;
}

/**
 * Multi-instance Redis-backed express-rate-limit Store with bounded command timeout
 * and tightened fail-open local MemoryStore fallback if Redis is temporarily unreachable.
 *
 * When fallbackHitWeight > 1 (used for sensitive auth routes like login/register/recovery),
 * each failed-open request increments the local MemoryStore by fallbackHitWeight so a
 * multi-instance deployment bounds per-instance burst capacity during a Redis outage.
 */
export class RedisRateLimitStore implements Store {
  public readonly localKeys = false;
  public readonly prefix: string;
  public readonly fallbackHitWeight: number;
  private windowMs = 900_000;
  private readonly fallback = new MemoryStore();
  private inFallbackMode = false;

  constructor(
    private readonly redis: Redis,
    prefix: string,
    private readonly logger?: Logger,
    private readonly timeoutMs = 500,
    fallbackHitWeight = 1,
  ) {
    this.prefix = prefix;
    this.fallbackHitWeight = Math.max(1, Math.floor(fallbackHitWeight));
  }

  init(options: RateLimitLibOptions): void {
    this.windowMs = options.windowMs;
    this.fallback.init(options);
  }

  private prefixedKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  private async ensureConnected(): Promise<void> {
    if (this.redis.status === 'ready') {
      return;
    }
    if (this.redis.status === 'wait') {
      await withBoundedTimeout(this.redis.connect(), this.timeoutMs, 'Redis rate-limit connect');
      return;
    }
    throw new Error(`Rate-limit Redis not ready (status=${this.redis.status})`);
  }

  private handleRedisFallback(err: unknown): void {
    if (!this.inFallbackMode) {
      this.inFallbackMode = true;
      this.logger?.error(
        {
          event: 'rate_limit.redis_fallback',
          component: 'rate_limit_redis',
          prefix: this.prefix,
          fallbackHitWeight: this.fallbackHitWeight,
          err,
        },
        'Rate-limit Redis unavailable; tightened per-process fallback active',
      );
    }
  }

  private handleRedisRecovered(): void {
    if (this.inFallbackMode) {
      this.inFallbackMode = false;
      this.logger?.info(
        {
          event: 'rate_limit.redis_recovered',
          component: 'rate_limit_redis',
          prefix: this.prefix,
        },
        'Rate-limit Redis recovered; shared distributed limiting restored',
      );
    }
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    try {
      await this.ensureConnected();
      const prefixed = this.prefixedKey(key);
      const raw = await withBoundedTimeout<Array<[Error | null, unknown]> | null>(
        this.redis.pipeline().get(prefixed).pttl(prefixed).exec(),
        this.timeoutMs,
        'Redis rate-limit get',
      );

      const countRaw = raw?.[0]?.[1];
      const pttlRaw = raw?.[1]?.[1];
      this.handleRedisRecovered();
      if (countRaw === null || countRaw === undefined) {
        return undefined;
      }
      const totalHits = Number(countRaw);
      const pttl = Number(pttlRaw);
      return {
        totalHits: Number.isFinite(totalHits) ? totalHits : 0,
        resetTime: Number.isFinite(pttl) && pttl > 0 ? new Date(Date.now() + pttl) : undefined,
      };
    } catch (err) {
      this.handleRedisFallback(err);
      const fallbackInfo = await this.fallback.get(key);
      return fallbackInfo !== undefined
        ? { totalHits: fallbackInfo.totalHits, resetTime: fallbackInfo.resetTime }
        : undefined;
    }
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    try {
      await this.ensureConnected();
      const result = (await withBoundedTimeout(
        this.redis.eval(REDIS_INCREMENT_SCRIPT, 1, this.prefixedKey(key), String(this.windowMs)),
        this.timeoutMs,
        'Redis rate-limit increment',
      )) as [number | string, number | string];

      const totalHits = Number(result[0]);
      const pttl = Number(result[1]);
      this.handleRedisRecovered();
      return {
        totalHits: Number.isFinite(totalHits) ? totalHits : 1,
        resetTime: new Date(
          Date.now() + (Number.isFinite(pttl) && pttl > 0 ? pttl : this.windowMs),
        ),
      };
    } catch (err) {
      this.handleRedisFallback(err);
      let fallbackInfo = await this.fallback.increment(key);
      for (let i = 1; i < this.fallbackHitWeight; i += 1) {
        fallbackInfo = await this.fallback.increment(key);
      }
      return { totalHits: fallbackInfo.totalHits, resetTime: fallbackInfo.resetTime };
    }
  }

  async decrement(key: string): Promise<void> {
    try {
      await this.ensureConnected();
      await withBoundedTimeout(
        this.redis.decr(this.prefixedKey(key)),
        this.timeoutMs,
        'Redis rate-limit decrement',
      );
    } catch {
      await this.fallback.decrement(key);
    }
  }

  async resetKey(key: string): Promise<void> {
    try {
      await this.ensureConnected();
      await withBoundedTimeout(
        this.redis.del(this.prefixedKey(key)),
        this.timeoutMs,
        'Redis rate-limit resetKey',
      );
    } catch {
      await this.fallback.resetKey(key);
    }
  }

  shutdown(): void {
    this.fallback.shutdown();
  }
}

export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const skipHealth = options.skipHealth ?? true;
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    ...(options.store !== undefined ? { store: options.store } : {}),
    ...(skipHealth
      ? { skip: (req) => req.path.startsWith('/health/') || req.path === '/metrics' }
      : {}),
    handler: (req, res) => {
      sendError(res, {
        statusCode: 429,
        message: 'Too many requests, please try again later.',
        code: 'RATE_LIMITED',
        requestId: req.requestId ?? 'unknown',
      });
    },
  });
}

export interface AuthRateLimiters {
  login: RequestHandler;
  register: RequestHandler;
  refresh: RequestHandler;
  recovery: RequestHandler;
}

export function createAuthRateLimiters(
  env: AppEnv,
  redisClient?: Redis,
  logger?: Logger,
): AuthRateLimiters {
  if (env.NODE_ENV === 'development') {
    const noop: RequestHandler = (_req, _res, next) => next();
    return {
      login: noop,
      register: noop,
      refresh: noop,
      recovery: noop,
    };
  }

  const makeLimiter = (suffix: string, max: number, fallbackHitWeight: number): RequestHandler => {
    const store =
      redisClient !== undefined
        ? new RedisRateLimitStore(
            redisClient,
            `nuhvin:rl:auth:${suffix}:`,
            logger,
            500,
            fallbackHitWeight,
          )
        : undefined;
    return createRateLimiter({
      windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
      max,
      skipHealth: false,
      ...(store !== undefined ? { store } : {}),
    });
  };

  return {
    login: makeLimiter('login', env.AUTH_LOGIN_RATE_LIMIT_MAX, 2),
    register: makeLimiter('register', env.AUTH_REGISTER_RATE_LIMIT_MAX, 2),
    refresh: makeLimiter('refresh', env.AUTH_REFRESH_RATE_LIMIT_MAX, 1),
    recovery: makeLimiter('recovery', env.AUTH_RECOVERY_RATE_LIMIT_MAX, 2),
  };
}
