import type { Logger } from 'pino';
import type { DeviceTokenRepository } from '../repositories/deviceToken.repository.js';
import type { ReminderOccurrenceRepository } from '../repositories/reminderOccurrence.repository.js';

export class CleanupWorker {
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<void> | null = null;
  private stopped = false;

  constructor(
    private readonly deps: {
      occurrences: ReminderOccurrenceRepository;
      deviceTokens: DeviceTokenRepository;
      retentionDays: number;
      intervalMs?: number;
      logger: Logger;
    },
  ) {}

  async runOnce(
    now: Date = new Date(),
  ): Promise<{ prunedOccurrences: number; prunedTokens: number }> {
    const cutoff = new Date(now.getTime() - this.deps.retentionDays * 24 * 60 * 60 * 1000);
    const [prunedOccurrences, prunedTokens] = await Promise.all([
      this.deps.occurrences.pruneTerminalOlderThan(cutoff),
      this.deps.deviceTokens.pruneRevokedOlderThan(cutoff),
    ]);

    if (prunedOccurrences > 0 || prunedTokens > 0) {
      this.deps.logger.info(
        {
          event: 'reminder.cleanup_pruned',
          prunedOccurrences,
          prunedTokens,
          retentionDays: this.deps.retentionDays,
        },
        'reminder_cleanup',
      );
    }

    return { prunedOccurrences, prunedTokens };
  }

  start(): void {
    this.stopped = false;
    if (this.timer !== undefined) {
      return;
    }
    const interval = this.deps.intervalMs ?? 6 * 60 * 60 * 1000;
    this.timer = setInterval(() => {
      if (!this.stopped && this.running === null) {
        this.running = this.runOnce()
          .then(() => undefined)
          .catch((err: unknown) => {
            this.deps.logger.error({ component: 'cleanup_worker', err }, 'Cleanup sweep failed');
          })
          .finally(() => {
            this.running = null;
          });
      }
    }, interval);
    this.timer.unref();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    if (this.running !== null) {
      await this.running.catch(() => undefined);
    }
  }
}
