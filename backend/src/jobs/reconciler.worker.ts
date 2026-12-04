import type { Logger } from 'pino';
import type { AppEnv } from '../config/env.js';
import type { ReminderRepository } from '../repositories/reminder.repository.js';
import type { ReminderOccurrenceRepository } from '../repositories/reminderOccurrence.repository.js';
import { computeNextScheduleWithCatchUp } from '../utils/recurrence.js';
import type { ReminderProcessor } from './reminder.worker.js';
import type { ReminderQueuePort } from './reminderQueue.js';

export interface ReconcileSweepSummary {
  reclaimedToRetry: number;
  reclaimedToDeadLetter: number;
  outboxRecovered: number;
  polledProcessed: number;
  missingOccurrencesRecovered: number;
  unadvancedRemindersRecovered: number;
}

export class ReconcilerWorker {
  private timer: NodeJS.Timeout | undefined;
  private runningSweep: Promise<ReconcileSweepSummary> | null = null;
  private stopped = false;

  constructor(
    private readonly deps: {
      env: AppEnv;
      reminders: ReminderRepository;
      occurrences: ReminderOccurrenceRepository;
      queue: ReminderQueuePort;
      processor: ReminderProcessor;
      logger: Logger;
      nowFn?: () => Date;
    },
  ) {}

  async runSweep(): Promise<ReconcileSweepSummary> {
    if (this.runningSweep !== null) {
      return this.runningSweep;
    }

    const sweep = this.executeSweep().finally(() => {
      this.runningSweep = null;
    });
    this.runningSweep = sweep;
    return sweep;
  }

  private async executeSweep(): Promise<ReconcileSweepSummary> {
    const now = this.deps.nowFn ? this.deps.nowFn() : new Date();
    let reclaimedToRetry = 0;
    let reclaimedToDeadLetter = 0;
    let outboxRecovered = 0;
    let polledProcessed = 0;
    let missingOccurrencesRecovered = 0;
    let unadvancedRemindersRecovered = 0;

    // 0. Recover active reminders across MongoDB crash boundaries:
    // (a) reminder saved/rescheduled/advanced before its occurrence was persisted
    // (b) occurrence marked sent (or missed_window_expired) before reminder advanced/completed
    const catchUpWindowMs = this.deps.env.REMINDER_MISSED_WINDOW_HOURS * 60 * 60 * 1000;
    const activeScheduled = await this.deps.reminders.findActiveScheduledBatch(50);
    for (const rem of activeScheduled) {
      const existingOcc = await this.deps.occurrences.findForReminderVersion(rem._id, rem.version);

      if (existingOcc === null) {
        const { occurrence, created } = await this.deps.occurrences.createIdempotent({
          reminderId: rem._id,
          userId: rem.userId,
          taskId: rem.taskId,
          reminderVersion: rem.version,
          scheduledFor: rem.scheduledAt,
          maxAttempts: this.deps.env.REMINDER_MAX_ATTEMPTS,
        });
        if (created) {
          missingOccurrencesRecovered += 1;
        }
        if (this.deps.env.REMINDER_QUEUE_MODE === 'bullmq') {
          const enqueued = await this.deps.queue.enqueueOccurrence({
            occurrenceId: String(occurrence._id),
            reminderId: String(occurrence.reminderId),
            userId: String(occurrence.userId),
            runAt: occurrence.scheduledFor,
            attempt: occurrence.attemptCount,
          });
          if (enqueued) {
            await this.deps.occurrences.markOutboxEnqueued(occurrence._id);
          }
        }
        continue;
      }

      if (existingOcc.status === 'sent') {
        if (rem.repeatRule === 'NONE') {
          const marked = await this.deps.reminders.markOneTimeSent({
            reminderId: rem._id,
            expectedVersion: rem.version,
            sentAt: existingOcc.sentAt ?? now,
          });
          if (marked !== null) {
            unadvancedRemindersRecovered += 1;
          }
          continue;
        }

        const nextUtc = computeNextScheduleWithCatchUp({
          afterUtc: existingOcc.scheduledFor,
          now,
          anchorLocalDateTime: rem.anchorLocalDateTime,
          timezone: rem.timezone,
          repeatRule: rem.repeatRule,
          catchUpWindowMs,
        });
        if (nextUtc !== null) {
          const advanced = await this.deps.reminders.advanceRecurringSchedule({
            reminderId: rem._id,
            expectedVersion: rem.version,
            nextScheduledAt: nextUtc,
            lastTriggeredAt: existingOcc.sentAt ?? now,
          });
          if (advanced !== null) {
            unadvancedRemindersRecovered += 1;
            const { occurrence } = await this.deps.occurrences.createIdempotent({
              reminderId: advanced._id,
              userId: advanced.userId,
              taskId: advanced.taskId,
              reminderVersion: advanced.version,
              scheduledFor: nextUtc,
              maxAttempts: this.deps.env.REMINDER_MAX_ATTEMPTS,
            });
            if (this.deps.env.REMINDER_QUEUE_MODE === 'bullmq') {
              const enqueued = await this.deps.queue.enqueueOccurrence({
                occurrenceId: String(occurrence._id),
                reminderId: String(occurrence.reminderId),
                userId: String(occurrence.userId),
                runAt: nextUtc,
                attempt: occurrence.attemptCount,
              });
              if (enqueued) {
                await this.deps.occurrences.markOutboxEnqueued(occurrence._id);
              }
            }
          }
        }
        continue;
      }

      if (
        existingOcc.status === 'cancelled' &&
        existingOcc.cancelReason === 'missed_window_expired' &&
        rem.repeatRule !== 'NONE'
      ) {
        const nextUtc = computeNextScheduleWithCatchUp({
          afterUtc: existingOcc.scheduledFor,
          now,
          anchorLocalDateTime: rem.anchorLocalDateTime,
          timezone: rem.timezone,
          repeatRule: rem.repeatRule,
          catchUpWindowMs,
        });
        if (nextUtc !== null) {
          const advanced = await this.deps.reminders.advanceRecurringSchedule({
            reminderId: rem._id,
            expectedVersion: rem.version,
            nextScheduledAt: nextUtc,
            lastTriggeredAt: null,
          });
          if (advanced !== null) {
            unadvancedRemindersRecovered += 1;
            const { occurrence } = await this.deps.occurrences.createIdempotent({
              reminderId: advanced._id,
              userId: advanced.userId,
              taskId: advanced.taskId,
              reminderVersion: advanced.version,
              scheduledFor: nextUtc,
              maxAttempts: this.deps.env.REMINDER_MAX_ATTEMPTS,
            });
            if (this.deps.env.REMINDER_QUEUE_MODE === 'bullmq') {
              const enqueued = await this.deps.queue.enqueueOccurrence({
                occurrenceId: String(occurrence._id),
                reminderId: String(occurrence.reminderId),
                userId: String(occurrence.userId),
                runAt: nextUtc,
                attempt: occurrence.attemptCount,
              });
              if (enqueued) {
                await this.deps.occurrences.markOutboxEnqueued(occurrence._id);
              }
            }
          }
        }
      }
    }

    // 1. Reclaim expired processing leases (worker crash / timeout recovery)
    const expiredLeases = await this.deps.occurrences.findExpiredProcessingLeases(now, 50);
    for (const occ of expiredLeases) {
      if (occ.attemptCount >= occ.maxAttempts) {
        const dl = await this.deps.occurrences.reclaimExpiredLeaseToDeadLetter(occ, now);
        if (dl !== null) {
          reclaimedToDeadLetter += 1;
          const parent = await this.deps.reminders.findByIdForOwner(occ.reminderId, occ.userId);
          if (parent !== null) {
            await this.deps.reminders.markReminderFailed({
              reminderId: parent._id,
              expectedVersion: parent.version,
              errorCode: 'LEASE_EXHAUSTED',
              failedAt: now,
              setStatusFailed: parent.repeatRule === 'NONE',
            });
          }
          this.deps.logger.error(
            {
              event: 'reminder.dead_letter',
              occurrenceId: String(occ._id),
              reminderId: String(occ.reminderId),
              errorCode: 'LEASE_EXHAUSTED',
            },
            'Expired worker lease exhausted retry limit and moved to dead_letter',
          );
        }
      } else {
        const reclaimed = await this.deps.occurrences.reclaimExpiredLeaseToRetry(occ, now);
        if (reclaimed !== null) {
          reclaimedToRetry += 1;
          if (this.deps.env.REMINDER_QUEUE_MODE === 'bullmq') {
            const enqueued = await this.deps.queue.enqueueOccurrence({
              occurrenceId: String(reclaimed._id),
              reminderId: String(reclaimed.reminderId),
              userId: String(reclaimed.userId),
              runAt: now,
              attempt: reclaimed.attemptCount,
            });
            if (enqueued) {
              await this.deps.occurrences.markOutboxEnqueued(reclaimed._id);
            }
          }
        }
      }
    }

    // 2. Outbox recovery in BullMQ mode for occurrences persisted while Redis was unavailable
    if (this.deps.env.REMINDER_QUEUE_MODE === 'bullmq') {
      const pendingOutbox = await this.deps.occurrences.findPendingOutbox(50);
      for (const occ of pendingOutbox) {
        const runAt =
          occ.status === 'retry_wait' && occ.nextAttemptAt ? occ.nextAttemptAt : occ.scheduledFor;
        const enqueued = await this.deps.queue.enqueueOccurrence({
          occurrenceId: String(occ._id),
          reminderId: String(occ.reminderId),
          userId: String(occ.userId),
          runAt,
          attempt: occ.attemptCount,
        });
        if (enqueued) {
          await this.deps.occurrences.markOutboxEnqueued(occ._id);
          outboxRecovered += 1;
        }
      }

      // Also recover overdue scheduled/retry_wait jobs if Redis was flushed
      const overdueGraceCutoff = new Date(
        now.getTime() - Math.max(5000, this.deps.env.REMINDER_POLL_INTERVAL_MS),
      );
      const dueInBullMq = await this.deps.occurrences.findDueOccurrences(overdueGraceCutoff, 25);
      for (const occ of dueInBullMq) {
        await this.deps.queue.enqueueOccurrence({
          occurrenceId: String(occ._id),
          reminderId: String(occ.reminderId),
          userId: String(occ.userId),
          runAt: now,
          attempt: occ.attemptCount,
        });
      }
    }

    // 3. Direct due polling in mongo_poll mode
    if (this.deps.env.REMINDER_QUEUE_MODE === 'mongo_poll') {
      const due = await this.deps.occurrences.findDueOccurrences(now, 50);
      const concurrency = this.deps.env.REMINDER_WORKER_CONCURRENCY;
      for (let i = 0; i < due.length; i += concurrency) {
        if (this.stopped) {
          break;
        }
        const batch = due.slice(i, i + concurrency);
        await Promise.all(
          batch.map(async (occ) => {
            await this.deps.processor.processOccurrence(String(occ._id), 5_000, {
              source: 'mongo_poll_reconciler',
            });
            polledProcessed += 1;
          }),
        );
      }
    }

    // 4. Emit queue depth, oldest due age, retry, and dead-letter operational telemetry
    const metrics = await this.deps.occurrences.getMetrics(now);
    this.deps.logger.debug(
      {
        event: 'reminder.reconciler_sweep',
        queueMode: this.deps.env.REMINDER_QUEUE_MODE,
        reclaimedToRetry,
        reclaimedToDeadLetter,
        outboxRecovered,
        polledProcessed,
        missingOccurrencesRecovered,
        unadvancedRemindersRecovered,
        ...metrics,
      },
      'reminder_metrics',
    );

    return {
      reclaimedToRetry,
      reclaimedToDeadLetter,
      outboxRecovered,
      polledProcessed,
      missingOccurrencesRecovered,
      unadvancedRemindersRecovered,
    };
  }

  start(): void {
    this.stopped = false;
    if (this.timer !== undefined) {
      return;
    }
    this.timer = setInterval(() => {
      if (!this.stopped) {
        this.runSweep().catch((err: unknown) => {
          this.deps.logger.error(
            { component: 'reconciler_worker', err },
            'Reminder reconciler sweep failed',
          );
        });
      }
    }, this.deps.env.REMINDER_POLL_INTERVAL_MS);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    if (this.runningSweep !== null) {
      await this.runningSweep.catch(() => undefined);
    }
  }
}
