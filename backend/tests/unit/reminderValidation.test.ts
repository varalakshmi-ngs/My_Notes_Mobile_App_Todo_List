import { describe, expect, it } from 'vitest';
import { computeBackoffWithJitterMs } from '../../src/jobs/reminder.worker.js';
import { registerPushTokenBodySchema } from '../../src/validators/device.validator.js';
import {
  createReminderBodySchema,
  listRemindersQuerySchema,
  updateReminderBodySchema,
} from '../../src/validators/reminder.validator.js';

describe('Phase 4 reminder and device validators', () => {
  it('validates and normalizes createReminderBodySchema', () => {
    const valid = createReminderBodySchema.parse({
      taskId: '674f00000000000000000101',
      scheduledAt: '2026-12-10T10:30:00+05:30',
      timezone: 'Asia/Kolkata',
      repeatRule: 'weekly:fr,mo,fr',
    });

    expect(valid.scheduledAt.toISOString()).toBe('2026-12-10T05:00:00.000Z');
    expect(valid.repeatRule).toBe('WEEKLY:MO,FR');

    // Accepts standalone reminder without taskId when title is provided
    const standalone = createReminderBodySchema.parse({
      title: '  Drink water  ',
      scheduledAt: '2026-12-10T10:30:00+05:30',
      timezone: 'Asia/Kolkata',
    });
    expect(standalone.taskId).toBeUndefined();
    expect(standalone.title).toBe('Drink water');

    // Rejects reminder with neither taskId nor title
    expect(() =>
      createReminderBodySchema.parse({
        scheduledAt: '2026-12-10T10:30:00Z',
        timezone: 'UTC',
      }),
    ).toThrow();

    // Rejects unknown fields / MongoDB operators
    expect(() =>
      createReminderBodySchema.parse({
        taskId: '674f00000000000000000101',
        scheduledAt: '2026-12-10T10:30:00Z',
        timezone: 'UTC',
        $where: '1==1',
      }),
    ).toThrow();

    // Rejects invalid timezone & missing offset
    expect(() =>
      createReminderBodySchema.parse({
        taskId: '674f00000000000000000101',
        scheduledAt: '2026-12-10T10:30:00',
        timezone: 'Asia/Kolkata',
      }),
    ).toThrow();

    expect(() =>
      createReminderBodySchema.parse({
        taskId: '674f00000000000000000101',
        scheduledAt: '2026-12-10T10:30:00Z',
        timezone: 'Mars/Olympus',
      }),
    ).toThrow();
  });

  it('requires version and at least one mutable field on updateReminderBodySchema', () => {
    expect(() => updateReminderBodySchema.parse({ version: 1 })).toThrow();

    const parsed = updateReminderBodySchema.parse({
      version: 2,
      repeatRule: 'monthly',
    });
    expect(parsed.repeatRule).toBe('MONTHLY');
  });

  it('bounds listRemindersQuerySchema and validates from/to ordering', () => {
    const defaults = listRemindersQuerySchema.parse({});
    expect(defaults.limit).toBe(20);
    expect(defaults.sort).toBe('scheduledAt_asc');

    expect(() => listRemindersQuerySchema.parse({ limit: 101 })).toThrow();
    expect(() =>
      listRemindersQuerySchema.parse({
        from: '2026-12-12T00:00:00Z',
        to: '2026-12-10T00:00:00Z',
      }),
    ).toThrow();
  });

  it('validates registerPushTokenBodySchema and computes bounded exponential backoff with jitter', () => {
    const tokenPayload = registerPushTokenBodySchema.parse({
      deviceId: 'android-pixel-01',
      platform: 'android',
      provider: 'fcm',
      token: 'fcm-test-token-value-123456',
      appVersion: '1.0.0',
    });
    expect(tokenPayload.deviceId).toBe('android-pixel-01');

    expect(
      computeBackoffWithJitterMs({
        attemptCount: 1,
        baseBackoffMs: 15_000,
        maxBackoffMs: 900_000,
        jitterMaxMs: 5_000,
        randomFn: () => 0.5,
      }),
    ).toBe(17_500);

    expect(
      computeBackoffWithJitterMs({
        attemptCount: 10,
        baseBackoffMs: 15_000,
        maxBackoffMs: 900_000,
        jitterMaxMs: 5_000,
        randomFn: () => 1,
      }),
    ).toBe(905_000);
  });
});
