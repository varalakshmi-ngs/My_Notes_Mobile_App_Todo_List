import { describe, expect, it } from 'vitest';
import {
  BullMqReminderQueueAdapter,
  MongoPollReminderQueueAdapter,
  NoopReminderQueueAdapter,
  buildBullMqJobId,
  type ReminderQueuePort,
} from '../../src/jobs/reminderQueue.js';
import { createLogger } from '../../src/utils/logger.js';

describe('reminder queue adapters and jobId safety', () => {
  it('builds colon-free BullMQ job IDs and handles noop/mongo_poll adapters', async () => {
    const jobId = buildBullMqJobId('674f00000000000000000101', 0);
    expect(jobId).toBe('occ_674f00000000000000000101_a0');
    expect(jobId).not.toContain(':');

    const mongoPoll: ReminderQueuePort = new MongoPollReminderQueueAdapter();
    expect(await mongoPoll.isReady()).toBe(true);
    expect(
      await mongoPoll.enqueueOccurrence({
        occurrenceId: 'occ-1',
        reminderId: 'rem-1',
        userId: 'usr-1',
        runAt: new Date(),
        attempt: 0,
      }),
    ).toBe(true);
    expect((await mongoPoll.getMetrics()).mode).toBe('mongo_poll');
    await mongoPoll.close();

    const noop: ReminderQueuePort = new NoopReminderQueueAdapter();
    expect(await noop.isReady()).toBe(true);
    expect(
      await noop.enqueueOccurrence({
        occurrenceId: 'occ-1',
        reminderId: 'rem-1',
        userId: 'usr-1',
        runAt: new Date(),
        attempt: 0,
      }),
    ).toBe(false);
    await noop.close();
  });

  it('degrades safely to MongoDB outbox (returns false) when BullMQ Redis is unreachable and retries cleanly', async () => {
    const adapter = new BullMqReminderQueueAdapter(
      'redis://127.0.0.1:6399',
      createLogger('silent'),
    );
    const enqueuedFirst = await adapter.enqueueOccurrence({
      occurrenceId: '674f00000000000000000999',
      reminderId: '674f00000000000000000888',
      userId: '674f00000000000000000777',
      runAt: new Date(Date.now() + 60_000),
      attempt: 0,
    });
    expect(enqueuedFirst).toBe(false);
    // Repeated call after failed zero-retry connect must recover client state instead of getting wedged in 'end'
    const enqueuedSecond = await adapter.enqueueOccurrence({
      occurrenceId: '674f00000000000000000998',
      reminderId: '674f00000000000000000888',
      userId: '674f00000000000000000777',
      runAt: new Date(Date.now() + 60_000),
      attempt: 0,
    });
    expect(enqueuedSecond).toBe(false);
    expect(await adapter.isReady()).toBe(false);
    await adapter.close();
  });
});
