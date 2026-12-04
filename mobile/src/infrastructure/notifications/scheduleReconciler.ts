import type { ReminderDto } from '../../features/reminders/types/reminder.types';
import { getDeviceTimezone } from '../../shared/utils/dateTime';
import type {
  NotificationAdapter,
  NotificationPermissionStatus,
  NotificationPreferences,
} from './notificationAdapter';

const CATCH_UP_WINDOW_MS = 24 * 60 * 60 * 1000;
const IMMEDIATE_CATCH_UP_DELAY_MS = 2000;

export function buildOccurrenceNotificationId(
  reminderId: string,
  version: number,
  scheduledAtIso: string,
): string {
  const ts = Date.parse(scheduledAtIso);
  const suffix = Number.isNaN(ts) ? '0' : String(ts);
  return `rem_${reminderId}_v${version}_${suffix}`;
}

export function formatNotificationContent(input: {
  title?: string | null;
  taskTitle: string | null;
  hideContentOnLockScreen: boolean;
}): { title: string; body: string } {
  const isTaskLinked = input.taskTitle !== null;
  const heading = isTaskLinked ? 'Task Reminder' : 'To-Do Reminder';
  if (input.hideContentOnLockScreen) {
    return {
      title: heading,
      body: isTaskLinked
        ? 'You have a scheduled task reminder due.'
        : 'You have a scheduled reminder due.',
    };
  }
  const safeTitle = (input.taskTitle ?? input.title ?? '').trim().slice(0, 120);
  return {
    title: heading,
    body:
      safeTitle.length > 0
        ? safeTitle
        : isTaskLinked
        ? 'You have a scheduled task reminder due.'
        : 'You have a scheduled reminder due.',
  };
}

export interface ReconcileResult {
  scheduledIds: string[];
  cancelledAll: boolean;
  timezoneChanged: boolean;
  currentTimezone: string;
}

/**
 * Reconciles device-local notifications against authoritative backend reminders.
 * - Clears all local schedules if permission is not granted or reminders are disabled.
 * - Replaces all scheduled triggers deterministically using stable per-occurrence IDs
 *   so edits, cancellations, task completions, and timezone changes never leave stale alerts.
 */
export async function reconcileLocalReminderSchedules(input: {
  adapter: NotificationAdapter;
  reminders: ReminderDto[];
  userId?: string;
  preferences?: NotificationPreferences;
  permissionStatus?: NotificationPermissionStatus;
  nowMs?: number;
}): Promise<ReconcileResult> {
  const nowMs = input.nowMs ?? Date.now();
  const prefs =
    input.preferences ?? (await input.adapter.getPreferences(input.userId));
  const permission =
    input.permissionStatus ?? (await input.adapter.getPermissionStatus());
  const currentTimezone = getDeviceTimezone();
  const timezoneChanged =
    prefs.lastKnownTimezone !== null &&
    prefs.lastKnownTimezone !== currentTimezone;

  if (prefs.lastKnownTimezone !== currentTimezone) {
    await input.adapter.setPreferences(
      {
        ...prefs,
        lastKnownTimezone: currentTimezone,
      },
      input.userId,
    );
  }

  // Always clear stale triggers before rebuilding the active set so cancelled/edited/completed
  // reminders are removed immediately and deterministically.
  await input.adapter.cancelAllNotifications();

  if (!prefs.remindersEnabled || permission !== 'granted') {
    return {
      scheduledIds: [],
      cancelledAll: true,
      timezoneChanged,
      currentTimezone,
    };
  }

  const scheduledIds: string[] = [];
  const seenOccurrenceIds = new Set<string>();

  for (const reminder of input.reminders) {
    if (reminder.status !== 'scheduled') {
      continue;
    }
    const targetMs = Date.parse(reminder.scheduledAt);
    if (Number.isNaN(targetMs)) {
      continue;
    }

    // Skip occurrences strictly older than the 24h catch-up window;
    // fire recent missed occurrences once shortly after reconciliation.
    let triggerAtMs = targetMs;
    if (targetMs <= nowMs) {
      if (nowMs - targetMs > CATCH_UP_WINDOW_MS) {
        continue;
      }
      triggerAtMs = nowMs + IMMEDIATE_CATCH_UP_DELAY_MS;
    }

    const notificationId = buildOccurrenceNotificationId(
      reminder.id,
      reminder.version,
      reminder.scheduledAt,
    );
    if (seenOccurrenceIds.has(notificationId)) {
      continue;
    }
    seenOccurrenceIds.add(notificationId);

    const content = formatNotificationContent({
      title: reminder.title ?? null,
      taskTitle: reminder.taskTitle,
      hideContentOnLockScreen: prefs.hideContentOnLockScreen,
    });

    await input.adapter.scheduleNotification({
      id: notificationId,
      triggerAtMs,
      title: content.title,
      body: content.body,
      taskId: reminder.taskId ?? '',
      reminderId: reminder.id,
    });
    scheduledIds.push(notificationId);
  }

  return {
    scheduledIds,
    cancelledAll: false,
    timezoneChanged,
    currentTimezone,
  };
}

export async function clearAllLocalReminders(
  adapter: NotificationAdapter,
): Promise<void> {
  await adapter.cancelAllNotifications();
}
