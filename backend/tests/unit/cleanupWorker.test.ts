import { describe, expect, it, vi } from 'vitest';
import { CleanupWorker } from '../../src/jobs/cleanup.worker.js';
import type { DeviceTokenRepository } from '../../src/repositories/deviceToken.repository.js';
import type { ReminderOccurrenceRepository } from '../../src/repositories/reminderOccurrence.repository.js';
import { createLogger } from '../../src/utils/logger.js';

describe('CleanupWorker', () => {
  it('computes retention cutoff and prunes terminal occurrences and revoked tokens', async () => {
    const pruneTerminalOlderThan = vi.fn().mockResolvedValue(3);
    const pruneRevokedOlderThan = vi.fn().mockResolvedValue(1);
    const worker = new CleanupWorker({
      occurrences: { pruneTerminalOlderThan } as unknown as ReminderOccurrenceRepository,
      deviceTokens: { pruneRevokedOlderThan } as unknown as DeviceTokenRepository,
      retentionDays: 30,
      logger: createLogger('silent'),
    });

    const now = new Date('2026-12-09T00:00:00.000Z');
    const result = await worker.runOnce(now);

    const expectedCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    expect(pruneTerminalOlderThan).toHaveBeenCalledWith(expectedCutoff);
    expect(pruneRevokedOlderThan).toHaveBeenCalledWith(expectedCutoff);
    expect(result).toEqual({ prunedOccurrences: 3, prunedTokens: 1 });
  });

  it('starts and stops cleanly without leaving active timers', async () => {
    const worker = new CleanupWorker({
      occurrences: {
        pruneTerminalOlderThan: vi.fn().mockResolvedValue(0),
      } as unknown as ReminderOccurrenceRepository,
      deviceTokens: {
        pruneRevokedOlderThan: vi.fn().mockResolvedValue(0),
      } as unknown as DeviceTokenRepository,
      retentionDays: 30,
      intervalMs: 60_000,
      logger: createLogger('silent'),
    });

    worker.start();
    worker.start(); // idempotent start
    await worker.stop();
  });
});
