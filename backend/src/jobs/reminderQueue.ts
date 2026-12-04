import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { ReminderQueueMode } from '../config/env.js';

export const REMINDER_QUEUE_NAME = 'nuhvin-reminders';

export interface ReminderJobData {
  occurrenceId: string;
  reminderId: string;
  userId: string;
  attempt: number;
}

export interface ReminderQueueMetrics {
  mode: ReminderQueueMode;
  connected: boolean;
  waiting: number;
  delayed: number;
  active: number;
}

export interface ReminderQueuePort {
  readonly mode: ReminderQueueMode;
  enqueueOccurrence(input: {
    occurrenceId: string;
    reminderId: string;
    userId: string;
    runAt: Date;
    attempt: number;
  }): Promise<boolean>;
  removeOccurrenceJobs(occurrenceId: string, maxAttemptHint?: number): Promise<void>;
  isReady(): Promise<boolean>;
  getMetrics(): Promise<ReminderQueueMetrics>;
  close(): Promise<void>;
}

export function buildBullMqJobId(occurrenceId: string, attempt: number): string {
  // BullMQ prohibits ':' inside custom jobIds
  return `occ_${occurrenceId}_a${attempt}`;
}

export function createBullMqRedisConnection(
  redisUrl: string,
  logger: Logger,
  options: { enableOfflineQueue?: boolean; maxReconnectAttempts?: number } = {},
): Redis {
  const maxReconnects = options.maxReconnectAttempts ?? Number.POSITIVE_INFINITY;
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    enableOfflineQueue: options.enableOfflineQueue ?? true,
    connectTimeout: 1000,
    lazyConnect: true,
    retryStrategy(times) {
      if (times > maxReconnects) {
        return null;
      }
      return Math.min(times * 250, 3000);
    },
  });

  client.on('error', (err) => {
    logger.warn({ component: 'redis', err }, 'Redis client error');
  });

  return client;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    timer.unref();
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

export class BullMqReminderQueueAdapter implements ReminderQueuePort {
  public readonly mode: ReminderQueueMode = 'bullmq';
  private redis: Redis;
  private queue: Queue<ReminderJobData>;
  private connectingPromise: Promise<void> | null = null;
  private closed = false;

  constructor(
    private readonly redisUrl: string,
    private readonly logger: Logger,
  ) {
    // Producer Queue fails fast when Redis is unavailable so HTTP requests fall back
    // to MongoDB outboxState='pending' instead of blocking indefinitely.
    const pair = this.buildClientAndQueue();
    this.redis = pair.redis;
    this.queue = pair.queue;
  }

  private buildClientAndQueue(): { redis: Redis; queue: Queue<ReminderJobData> } {
    const redis = createBullMqRedisConnection(this.redisUrl, this.logger, {
      enableOfflineQueue: false,
      maxReconnectAttempts: 0,
    });
    const queue = new Queue<ReminderJobData>(REMINDER_QUEUE_NAME, {
      connection: redis,
      defaultJobOptions: {
        attempts: 1, // Durable retry backoff & dead-letter are managed in MongoDB
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
    return { redis, queue };
  }

  async connect(): Promise<void> {
    if (this.closed) {
      throw new Error('BullMqReminderQueueAdapter is closed');
    }
    if (this.redis.status === 'ready') {
      return;
    }
    if (this.connectingPromise !== null) {
      return this.connectingPromise;
    }

    this.connectingPromise = (async () => {
      try {
        // ioredis cannot call connect() once status reaches 'end' after a failed
        // zero-retry connect; recreate client + Queue so outage recovery succeeds.
        if (this.redis.status === 'end') {
          await withTimeout(this.queue.close(), 500, 'BullMQ stale queue close').catch(
            () => undefined,
          );
          const next = this.buildClientAndQueue();
          this.redis = next.redis;
          this.queue = next.queue;
        }
        if (this.redis.status === 'wait') {
          await withTimeout(this.redis.connect(), 1000, 'Redis connect');
          return;
        }
        if (this.redis.status === 'connecting' || this.redis.status === 'reconnecting') {
          throw new Error(`Redis connection not ready (status=${this.redis.status})`);
        }
      } finally {
        this.connectingPromise = null;
      }
    })();

    return this.connectingPromise;
  }

  async enqueueOccurrence(input: {
    occurrenceId: string;
    reminderId: string;
    userId: string;
    runAt: Date;
    attempt: number;
  }): Promise<boolean> {
    try {
      await this.connect();
      const delay = Math.max(0, input.runAt.getTime() - Date.now());
      const jobId = buildBullMqJobId(input.occurrenceId, input.attempt);
      await withTimeout(
        this.queue.add(
          'deliver_reminder',
          {
            occurrenceId: input.occurrenceId,
            reminderId: input.reminderId,
            userId: input.userId,
            attempt: input.attempt,
          },
          {
            jobId,
            delay,
          },
        ),
        1000,
        'BullMQ enqueue',
      );
      return true;
    } catch (err) {
      this.logger.warn(
        {
          component: 'reminder_queue',
          occurrenceId: input.occurrenceId,
          err,
        },
        'Failed to enqueue occurrence into BullMQ; MongoDB outbox retained as pending',
      );
      return false;
    }
  }

  async removeOccurrenceJobs(occurrenceId: string, maxAttemptHint = 5): Promise<void> {
    try {
      await this.connect();
      for (let attempt = 0; attempt <= maxAttemptHint; attempt += 1) {
        const job = await this.queue.getJob(buildBullMqJobId(occurrenceId, attempt));
        if (job !== undefined) {
          await job.remove().catch(() => undefined);
        }
      }
    } catch (err) {
      this.logger.debug(
        { component: 'reminder_queue', occurrenceId, err },
        'Best-effort BullMQ job removal skipped',
      );
    }
  }

  async isReady(): Promise<boolean> {
    try {
      await this.connect();
      const pong = await this.redis.ping();
      return pong === 'PONG';
    } catch {
      return false;
    }
  }

  async getMetrics(): Promise<ReminderQueueMetrics> {
    try {
      await this.connect();
      const counts = await this.queue.getJobCounts('waiting', 'delayed', 'active');
      return {
        mode: this.mode,
        connected: this.redis.status === 'ready',
        waiting: counts.waiting ?? 0,
        delayed: counts.delayed ?? 0,
        active: counts.active ?? 0,
      };
    } catch {
      return {
        mode: this.mode,
        connected: false,
        waiting: 0,
        delayed: 0,
        active: 0,
      };
    }
  }

  async close(): Promise<void> {
    this.closed = true;
    await withTimeout(this.queue.close(), 1000, 'BullMQ queue close').catch(() => undefined);
    if (this.redis.status !== 'end') {
      this.redis.disconnect();
    }
  }
}

export class MongoPollReminderQueueAdapter implements ReminderQueuePort {
  public readonly mode: ReminderQueueMode = 'mongo_poll';

  enqueueOccurrence(): Promise<boolean> {
    // MongoDB reminder_occurrences is directly polled by reconciler in mongo_poll mode
    return Promise.resolve(true);
  }

  removeOccurrenceJobs(): Promise<void> {
    // Authoritative status in MongoDB prevents execution
    return Promise.resolve();
  }

  isReady(): Promise<boolean> {
    return Promise.resolve(true);
  }

  getMetrics(): Promise<ReminderQueueMetrics> {
    return Promise.resolve({
      mode: this.mode,
      connected: true,
      waiting: 0,
      delayed: 0,
      active: 0,
    });
  }

  close(): Promise<void> {
    // No external connection
    return Promise.resolve();
  }
}

export class NoopReminderQueueAdapter implements ReminderQueuePort {
  public readonly mode: ReminderQueueMode = 'disabled';

  enqueueOccurrence(): Promise<boolean> {
    return Promise.resolve(false);
  }

  removeOccurrenceJobs(): Promise<void> {
    // No-op
    return Promise.resolve();
  }

  isReady(): Promise<boolean> {
    return Promise.resolve(true);
  }

  getMetrics(): Promise<ReminderQueueMetrics> {
    return Promise.resolve({
      mode: this.mode,
      connected: false,
      waiting: 0,
      delayed: 0,
      active: 0,
    });
  }

  close(): Promise<void> {
    // No-op
    return Promise.resolve();
  }
}

export function createReminderQueueAdapter(input: {
  mode: ReminderQueueMode;
  redisUrl: string | undefined;
  logger: Logger;
}): ReminderQueuePort {
  if (input.mode === 'bullmq') {
    if (input.redisUrl === undefined) {
      throw new Error('REDIS_URL is required when REMINDER_QUEUE_MODE=bullmq');
    }
    return new BullMqReminderQueueAdapter(input.redisUrl, input.logger);
  }
  if (input.mode === 'mongo_poll') {
    return new MongoPollReminderQueueAdapter();
  }
  return new NoopReminderQueueAdapter();
}
