import type { ReminderDto } from '../../features/reminders/types/reminder.types';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  parseAndValidateTapPayload,
  type LocalScheduleRequest,
  type NotificationAdapter,
  type NotificationPermissionStatus,
  type NotificationPreferences,
  type NotificationTapPayload,
} from './notificationAdapter';
import {
  buildOccurrenceNotificationId,
  clearAllLocalReminders,
  formatNotificationContent,
  reconcileLocalReminderSchedules,
} from './scheduleReconciler';

class FakeNotificationAdapter implements NotificationAdapter {
  public permission: NotificationPermissionStatus = 'granted';
  public prefs: NotificationPreferences = {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
  };
  public scheduled: LocalScheduleRequest[] = [];
  public cancelAllCalls = 0;

  async getPermissionStatus() {
    return this.permission;
  }

  async requestPermission() {
    return this.permission;
  }

  async scheduleNotification(req: LocalScheduleRequest) {
    this.scheduled.push(req);
  }

  async cancelNotification(id: string) {
    this.scheduled = this.scheduled.filter(s => s.id !== id);
  }

  async cancelAllNotifications() {
    this.cancelAllCalls += 1;
    this.scheduled = [];
  }

  async getInitialNotification(): Promise<NotificationTapPayload | null> {
    return null;
  }

  addTapListener() {
    return () => undefined;
  }

  async getPreferences() {
    return { ...this.prefs };
  }

  async setPreferences(next: NotificationPreferences) {
    this.prefs = { ...next };
  }
}

describe('Phase 4 notification adapter, schedule reconciler, and tap validation', () => {
  const baseNow = Date.parse('2026-12-03T12:00:00.000Z');

  const sampleScheduled: ReminderDto = {
    id: '674f00000000000000000201',
    taskId: '674f00000000000000000101',
    title: null,
    taskTitle: 'Confidential Doctor Appointment',
    scheduledAt: '2026-12-03T14:00:00.000Z',
    timezone: 'UTC',
    anchorLocalDateTime: '2026-12-03T14:00',
    repeatRule: 'NONE',
    status: 'scheduled',
    lastTriggeredAt: null,
    cancelReason: null,
    lastErrorCode: null,
    lastErrorAt: null,
    version: 1,
    createdAt: '2026-12-03T10:00:00.000Z',
    updatedAt: '2026-12-03T10:00:00.000Z',
  };

  it('validates notification tap deep-link payloads and rejects malformed external intents', () => {
    expect(
      parseAndValidateTapPayload({
        type: 'task_reminder',
        taskId: '674f00000000000000000101',
        reminderId: '674f00000000000000000201',
      }),
    ).toEqual({
      type: 'task_reminder',
      taskId: '674f00000000000000000101',
      reminderId: '674f00000000000000000201',
    });

    expect(
      parseAndValidateTapPayload({
        type: 'task_reminder',
        taskId: null,
        reminderId: '674f00000000000000000201',
      }),
    ).toEqual({
      type: 'task_reminder',
      taskId: null,
      reminderId: '674f00000000000000000201',
    });

    expect(
      parseAndValidateTapPayload({
        type: 'evil_redirect',
        taskId: '674f00000000000000000101',
        reminderId: '674f00000000000000000201',
      }),
    ).toBeNull();
    expect(
      parseAndValidateTapPayload({
        type: 'task_reminder',
        taskId: '../admin',
        reminderId: '674f00000000000000000201',
      }),
    ).toBeNull();
    expect(parseAndValidateTapPayload(null)).toBeNull();
  });

  it('masks lock-screen notification content by default and respects explicit preview opt-in', () => {
    expect(
      formatNotificationContent({
        taskTitle: 'Confidential Doctor Appointment',
        hideContentOnLockScreen: true,
      }),
    ).toEqual({
      title: 'Task Reminder',
      body: 'You have a scheduled task reminder due.',
    });

    expect(
      formatNotificationContent({
        taskTitle: 'Submit sprint report',
        hideContentOnLockScreen: false,
      }),
    ).toEqual({
      title: 'Task Reminder',
      body: 'Submit sprint report',
    });

    expect(
      formatNotificationContent({
        title: 'Take vitamins',
        taskTitle: null,
        hideContentOnLockScreen: false,
      }),
    ).toEqual({
      title: 'To-Do Reminder',
      body: 'Take vitamins',
    });
  });

  it('reconciles stable occurrence IDs, handles timezone drift, skips >24h stale, and clears on logout or permission denial', async () => {
    const adapter = new FakeNotificationAdapter();
    adapter.prefs.lastKnownTimezone = 'America/New_York';

    const cancelledReminder: ReminderDto = {
      ...sampleScheduled,
      id: '674f00000000000000000202',
      status: 'cancelled',
    };
    const staleMissed: ReminderDto = {
      ...sampleScheduled,
      id: '674f00000000000000000203',
      scheduledAt: '2026-12-01T09:00:00.000Z', // >24h before baseNow
    };
    const recentMissed: ReminderDto = {
      ...sampleScheduled,
      id: '674f00000000000000000204',
      scheduledAt: '2026-12-03T11:30:00.000Z', // 30m ago -> catch-up once
    };

    const result = await reconcileLocalReminderSchedules({
      adapter,
      reminders: [
        sampleScheduled,
        cancelledReminder,
        staleMissed,
        recentMissed,
      ],
      nowMs: baseNow,
    });

    expect(result.cancelledAll).toBe(false);
    expect(result.scheduledIds).toEqual([
      buildOccurrenceNotificationId(
        sampleScheduled.id,
        sampleScheduled.version,
        sampleScheduled.scheduledAt,
      ),
      buildOccurrenceNotificationId(
        recentMissed.id,
        recentMissed.version,
        recentMissed.scheduledAt,
      ),
    ]);
    expect(adapter.scheduled).toHaveLength(2);
    // Privacy default hides task title
    expect(adapter.scheduled[0]?.body).toBe(
      'You have a scheduled task reminder due.',
    );
    expect(adapter.scheduled[1]?.triggerAtMs).toBe(baseNow + 2000);

    // Permission revoked -> cancels all local notifications
    adapter.permission = 'blocked';
    const revokedRes = await reconcileLocalReminderSchedules({
      adapter,
      reminders: [sampleScheduled],
      nowMs: baseNow,
    });
    expect(revokedRes.cancelledAll).toBe(true);
    expect(adapter.scheduled).toHaveLength(0);

    // Explicit logout clear
    adapter.permission = 'granted';
    await reconcileLocalReminderSchedules({
      adapter,
      reminders: [sampleScheduled],
      nowMs: baseNow,
    });
    expect(adapter.scheduled).toHaveLength(1);
    await clearAllLocalReminders(adapter);
    expect(adapter.scheduled).toHaveLength(0);
  });
});
