import { randomUUID } from 'node:crypto';
import { Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { AppEnv } from '../config/env.js';
import type { ReminderCancelReason } from '../models/Reminder.model.js';
import type { DeliveryOutcome } from '../models/ReminderOccurrence.model.js';
import type { ReminderRepository } from '../repositories/reminder.repository.js';
import type {
  PersistedOccurrence,
  ReminderOccurrenceRepository,
} from '../repositories/reminderOccurrence.repository.js';
import type { TaskRepository } from '../repositories/task.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import type { NotificationService } from '../services/notification.service.js';
import { computeNextScheduleWithCatchUp } from '../utils/recurrence.js';
import {
  REMINDER_QUEUE_NAME,
  createBullMqRedisConnection,
  type ReminderJobData,
  type ReminderQueuePort,
} from './reminderQueue.js';

export type ReminderDispatchSource = 'bullmq_worker' | 'mongo_poll_reconciler' | 'direct';

export interface OccurrenceExecutionContext {
  source: ReminderDispatchSource;
  jobId?: string;
}

export type ProcessOccurrenceResult =
  | { action: 'noop_not_claimable' }
  | { action: 'fenced_cancelled'; reason: string }
  | { action: 'missed_expired' }
  | { action: 'sent'; deliveryOutcome: DeliveryOutcome; nextOccurrenceId?: string }
  | { action: 'retry_scheduled'; nextAttemptAt: Date; attemptCount: number }
  | { action: 'dead_letter'; errorCode: string };

export function computeBackoffWithJitterMs(input: {
  attemptCount: number;
  baseBackoffMs: number;
  maxBackoffMs: number;
  jitterMaxMs: number;
  randomFn?: () => number;
}): number {
  const exponent = Math.max(0, input.attemptCount - 1);
  const exponential = Math.min(input.maxBackoffMs, input.baseBackoffMs * 2 ** exponent);
  const rand = input.randomFn ? input.randomFn() : Math.random();
  const jitter = Math.floor(Math.max(0, Math.min(1, rand)) * input.jitterMaxMs);
  return exponential + jitter;
}

export interface ReminderProcessorDependencies {
  env: AppEnv;
  reminders: ReminderRepository;
  occurrences: ReminderOccurrenceRepository;
  tasks: TaskRepository;
  users: UserRepository;
  notifications: NotificationService;
  queue: ReminderQueuePort;
  logger: Logger;
  workerId?: string;
  nowFn?: () => Date;
  randomFn?: () => number;
}

export class ReminderProcessor {
  public readonly workerId: string;
  private readonly nowFn: () => Date;
  private readonly randomFn: (() => number) | undefined;

  constructor(private readonly deps: ReminderProcessorDependencies) {
    this.workerId = deps.workerId ?? `worker-${process.pid}-${randomUUID().slice(0, 8)}`;
    this.nowFn = deps.nowFn ?? (() => new Date());
    this.randomFn = deps.randomFn;
  }

  private async enqueueNextOccurrence(occ: PersistedOccurrence): Promise<void> {
    const enqueued = await this.deps.queue.enqueueOccurrence({
      occurrenceId: String(occ._id),
      reminderId: String(occ.reminderId),
      userId: String(occ.userId),
      runAt: occ.scheduledFor,
      attempt: occ.attemptCount,
    });
    if (enqueued) {
      await this.deps.occurrences.markOutboxEnqueued(occ._id);
    }
  }

  private async scheduleNextForRecurringReminder(input: {
    reminderId: PersistedOccurrence['reminderId'];
    reminderVersion: number;
    anchorLocalDateTime: string;
    timezone: string;
    repeatRule: string;
    afterUtc: Date;
    lastTriggeredAt: Date | null;
    now: Date;
  }): Promise<string | undefined> {
    const catchUpWindowMs = this.deps.env.REMINDER_MISSED_WINDOW_HOURS * 60 * 60 * 1000;
    const nextUtc = computeNextScheduleWithCatchUp({
      afterUtc: input.afterUtc,
      now: input.now,
      anchorLocalDateTime: input.anchorLocalDateTime,
      timezone: input.timezone,
      repeatRule: input.repeatRule,
      catchUpWindowMs,
    });

    if (nextUtc === null) {
      return undefined;
    }

    const updatedReminder = await this.deps.reminders.advanceRecurringSchedule({
      reminderId: input.reminderId,
      expectedVersion: input.reminderVersion,
      nextScheduledAt: nextUtc,
      lastTriggeredAt: input.lastTriggeredAt,
    });

    if (updatedReminder === null) {
      // Reminder was concurrently edited, cancelled, or deleted
      return undefined;
    }

    const { occurrence } = await this.deps.occurrences.createIdempotent({
      reminderId: updatedReminder._id,
      userId: updatedReminder.userId,
      taskId: updatedReminder.taskId,
      reminderVersion: updatedReminder.version,
      scheduledFor: nextUtc,
      maxAttempts: this.deps.env.REMINDER_MAX_ATTEMPTS,
    });

    await this.enqueueNextOccurrence(occurrence);
    return String(occurrence._id);
  }

  private async moveToDeadLetter(input: {
    occ: PersistedOccurrence;
    isOneTime: boolean;
    errorCode: string;
    errorMessage: string;
    now: Date;
    executionContext?: OccurrenceExecutionContext;
  }): Promise<ProcessOccurrenceResult> {
    await this.deps.occurrences.markDeadLetter({
      occurrenceId: input.occ._id,
      workerId: this.workerId,
      errorCode: input.errorCode,
      errorMessage: input.errorMessage,
    });

    await this.deps.reminders.markReminderFailed({
      reminderId: input.occ.reminderId,
      expectedVersion: input.occ.reminderVersion,
      errorCode: input.errorCode,
      failedAt: input.now,
      setStatusFailed: input.isOneTime,
    });

    this.deps.logger.error(
      {
        event: 'reminder.dead_letter',
        occurrenceId: String(input.occ._id),
        reminderId: String(input.occ.reminderId),
        userId: String(input.occ.userId),
        attemptCount: input.occ.attemptCount,
        maxAttempts: input.occ.maxAttempts,
        errorCode: input.errorCode,
        errorMessage: input.errorMessage,
        dispatchSource: input.executionContext?.source ?? 'direct',
        ...(input.executionContext?.jobId !== undefined
          ? { bullmqJobId: input.executionContext.jobId }
          : {}),
      },
      'Reminder occurrence moved to dead_letter after retry exhaustion or permanent error',
    );

    return { action: 'dead_letter', errorCode: input.errorCode };
  }

  async processOccurrence(
    occurrenceId: string,
    claimGraceMs = 5_000,
    executionContext?: OccurrenceExecutionContext,
  ): Promise<ProcessOccurrenceResult> {
    const now = this.nowFn();
    const claimWindowEnd = new Date(now.getTime() + claimGraceMs);

    const occ = await this.deps.occurrences.claimLease({
      occurrenceId,
      workerId: this.workerId,
      now,
      leaseDurationMs: this.deps.env.REMINDER_LEASE_DURATION_MS,
      claimWindowEnd,
    });

    if (occ === null) {
      return { action: 'noop_not_claimable' };
    }

    // Re-read authoritative parent reminder and check version/status fence
    const reminder = await this.deps.reminders.findByIdForOwner(occ.reminderId, occ.userId);
    if (
      reminder === null ||
      reminder.deletedAt !== null ||
      reminder.status !== 'scheduled' ||
      reminder.version !== occ.reminderVersion
    ) {
      const reason =
        reminder === null || reminder.deletedAt !== null
          ? 'reminder_deleted'
          : reminder.status !== 'scheduled'
            ? (reminder.cancelReason ?? `reminder_${reminder.status}`)
            : 'reminder_rescheduled';
      await this.deps.occurrences.markFencedCancelled({
        occurrenceId: occ._id,
        workerId: this.workerId,
        cancelReason: reason,
      });
      return { action: 'fenced_cancelled', reason };
    }

    // Re-read authoritative task eligibility immediately before dispatch when linked to a task
    let linkedTaskTitle: string | null = null;
    if (reminder.taskId !== null) {
      const task = await this.deps.tasks.findActiveByIdForOwner(reminder.taskId, occ.userId);
      if (task === null || task.status === 'completed') {
        const reason: ReminderCancelReason = task === null ? 'task_deleted' : 'task_completed';
        await this.deps.reminders.markCancelledBySystem({
          reminderId: reminder._id,
          reason,
        });
        await this.deps.occurrences.markFencedCancelled({
          occurrenceId: occ._id,
          workerId: this.workerId,
          cancelReason: reason,
        });
        return { action: 'fenced_cancelled', reason };
      }
      linkedTaskTitle = task.title;
    }

    // Verify user account remains active
    const user = await this.deps.users.findById(String(occ.userId));
    if (user === null || user.status !== 'active') {
      await this.deps.reminders.markCancelledBySystem({
        reminderId: reminder._id,
        reason: 'user_inactive',
      });
      await this.deps.occurrences.markFencedCancelled({
        occurrenceId: occ._id,
        workerId: this.workerId,
        cancelReason: 'user_inactive',
      });
      return { action: 'fenced_cancelled', reason: 'user_inactive' };
    }

    // Check missed catch-up window (> 24h stale by default)
    const catchUpWindowMs = this.deps.env.REMINDER_MISSED_WINDOW_HOURS * 60 * 60 * 1000;
    if (now.getTime() - occ.scheduledFor.getTime() > catchUpWindowMs) {
      if (reminder.repeatRule === 'NONE') {
        await this.moveToDeadLetter({
          occ,
          isOneTime: true,
          errorCode: 'MISSED_WINDOW_EXPIRED',
          errorMessage: 'Reminder occurrence exceeded catch-up window',
          now,
          ...(executionContext !== undefined ? { executionContext } : {}),
        });
        return { action: 'missed_expired' };
      }

      await this.deps.occurrences.markFencedCancelled({
        occurrenceId: occ._id,
        workerId: this.workerId,
        cancelReason: 'missed_window_expired',
      });
      await this.scheduleNextForRecurringReminder({
        reminderId: reminder._id,
        reminderVersion: reminder.version,
        anchorLocalDateTime: reminder.anchorLocalDateTime,
        timezone: reminder.timezone,
        repeatRule: reminder.repeatRule,
        afterUtc: occ.scheduledFor,
        lastTriggeredAt: null,
        now,
      });
      return { action: 'missed_expired' };
    }

    const dispatch = await this.deps.notifications.deliverReminder({
      userId: String(occ.userId),
      taskId: reminder.taskId ? String(reminder.taskId) : null,
      taskTitle: linkedTaskTitle ?? reminder.title ?? 'Scheduled reminder',
      reminderId: String(reminder._id),
      occurrenceId: String(occ._id),
      now,
    });

    if (dispatch.kind === 'delivered') {
      const marked = await this.deps.occurrences.markSent({
        occurrenceId: occ._id,
        workerId: this.workerId,
        sentAt: now,
        deliveryOutcome: dispatch.deliveryOutcome,
        deliveryMetadata: dispatch.deliveryMetadata,
      });

      if (marked === null) {
        // Lease was lost mid-flight; do not advance duplicate occurrence
        return { action: 'noop_not_claimable' };
      }

      if (reminder.repeatRule === 'NONE') {
        await this.deps.reminders.markOneTimeSent({
          reminderId: reminder._id,
          expectedVersion: reminder.version,
          sentAt: now,
        });
        this.deps.logger.info(
          {
            event: 'reminder.delivered',
            occurrenceId: String(occ._id),
            reminderId: String(reminder._id),
            userId: String(occ.userId),
            deliveryOutcome: dispatch.deliveryOutcome,
            attemptCount: occ.attemptCount,
            dispatchSource: executionContext?.source ?? 'direct',
            ...(executionContext?.jobId !== undefined
              ? { bullmqJobId: executionContext.jobId }
              : {}),
          },
          'reminder_worker_event',
        );
        return { action: 'sent', deliveryOutcome: dispatch.deliveryOutcome };
      }

      const nextOccurrenceId = await this.scheduleNextForRecurringReminder({
        reminderId: reminder._id,
        reminderVersion: reminder.version,
        anchorLocalDateTime: reminder.anchorLocalDateTime,
        timezone: reminder.timezone,
        repeatRule: reminder.repeatRule,
        afterUtc: occ.scheduledFor,
        lastTriggeredAt: now,
        now,
      });

      this.deps.logger.info(
        {
          event: 'reminder.delivered',
          occurrenceId: String(occ._id),
          reminderId: String(reminder._id),
          userId: String(occ.userId),
          deliveryOutcome: dispatch.deliveryOutcome,
          attemptCount: occ.attemptCount,
          dispatchSource: executionContext?.source ?? 'direct',
          ...(executionContext?.jobId !== undefined ? { bullmqJobId: executionContext.jobId } : {}),
          ...(nextOccurrenceId !== undefined ? { nextOccurrenceId } : {}),
        },
        'reminder_worker_event',
      );

      return {
        action: 'sent',
        deliveryOutcome: dispatch.deliveryOutcome,
        ...(nextOccurrenceId !== undefined ? { nextOccurrenceId } : {}),
      };
    }

    if (dispatch.kind === 'permanent_failure' || occ.attemptCount >= occ.maxAttempts) {
      return this.moveToDeadLetter({
        occ,
        isOneTime: reminder.repeatRule === 'NONE',
        errorCode: dispatch.errorCode,
        errorMessage: dispatch.errorMessage,
        now,
        ...(executionContext !== undefined ? { executionContext } : {}),
      });
    }

    const backoffMs = computeBackoffWithJitterMs({
      attemptCount: occ.attemptCount,
      baseBackoffMs: this.deps.env.REMINDER_BASE_BACKOFF_MS,
      maxBackoffMs: this.deps.env.REMINDER_MAX_BACKOFF_MS,
      jitterMaxMs: this.deps.env.REMINDER_JITTER_MAX_MS,
      ...(this.randomFn !== undefined ? { randomFn: this.randomFn } : {}),
    });
    const nextAttemptAt = new Date(now.getTime() + backoffMs);

    const updatedRetry = await this.deps.occurrences.markRetryWait({
      occurrenceId: occ._id,
      workerId: this.workerId,
      nextAttemptAt,
      errorCode: dispatch.errorCode,
      errorMessage: dispatch.errorMessage,
    });

    if (updatedRetry !== null) {
      const enqueued = await this.deps.queue.enqueueOccurrence({
        occurrenceId: String(occ._id),
        reminderId: String(occ.reminderId),
        userId: String(occ.userId),
        runAt: nextAttemptAt,
        attempt: occ.attemptCount,
      });
      if (enqueued) {
        await this.deps.occurrences.markOutboxEnqueued(occ._id);
      }
    }

    this.deps.logger.warn(
      {
        event: 'reminder.retry_scheduled',
        occurrenceId: String(occ._id),
        reminderId: String(occ.reminderId),
        attemptCount: occ.attemptCount,
        maxAttempts: occ.maxAttempts,
        nextAttemptAt: nextAttemptAt.toISOString(),
        errorCode: dispatch.errorCode,
        dispatchSource: executionContext?.source ?? 'direct',
        ...(executionContext?.jobId !== undefined ? { bullmqJobId: executionContext.jobId } : {}),
      },
      'reminder_worker_event',
    );

    return {
      action: 'retry_scheduled',
      nextAttemptAt,
      attemptCount: occ.attemptCount,
    };
  }
}

export interface BullMqWorkerHandle {
  close(): Promise<void>;
}

export function startBullMqReminderWorker(input: {
  redisUrl: string;
  concurrency: number;
  processor: ReminderProcessor;
  logger: Logger;
}): BullMqWorkerHandle {
  const redis: Redis = createBullMqRedisConnection(input.redisUrl, input.logger);

  const worker = new Worker<ReminderJobData>(
    REMINDER_QUEUE_NAME,
    async (job) => {
      const bullmqJobId = job.id !== undefined ? String(job.id) : undefined;
      input.logger.info(
        {
          event: 'reminder.bullmq_job_received',
          occurrenceId: job.data.occurrenceId,
          reminderId: job.data.reminderId,
          userId: job.data.userId,
          attempt: job.data.attempt,
          ...(bullmqJobId !== undefined ? { bullmqJobId } : {}),
        },
        'reminder_worker_event',
      );
      await input.processor.processOccurrence(job.data.occurrenceId, 5_000, {
        source: 'bullmq_worker',
        ...(bullmqJobId !== undefined ? { jobId: bullmqJobId } : {}),
      });
    },
    {
      connection: redis,
      concurrency: input.concurrency,
    },
  );

  worker.on('failed', (job, err) => {
    input.logger.error(
      {
        component: 'bullmq_worker',
        jobId: job?.id,
        occurrenceId: job?.data?.occurrenceId,
        err,
      },
      'BullMQ worker job threw unexpected error',
    );
  });

  worker.on('error', (err) => {
    input.logger.warn({ component: 'bullmq_worker', err }, 'BullMQ worker connection error');
  });

  return {
    async close(): Promise<void> {
      await worker.close().catch(() => undefined);
      if (redis.status !== 'end') {
        await redis.quit().catch(() => {
          redis.disconnect();
        });
      }
    },
  };
}
