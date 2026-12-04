import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  parseAndValidateTapPayload,
  type LocalScheduleRequest,
  type NotificationAdapter,
  type NotificationPermissionStatus,
  type NotificationPreferences,
  type NotificationTapPayload,
} from '../../../mobile/src/infrastructure/notifications/notificationAdapter';

const PREFS_STORAGE_KEY = '@nuhvin/notification_prefs_v2';
const ANDROID_CHANNEL_ID = 'nuhvin_reminders_high';
const ANONYMOUS_PREFS_BUCKET = '__default__';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

interface StoredPreferencesEnvelope {
  v: 2;
  byUser: Record<string, NotificationPreferences>;
}

function resolveUserBucket(userId?: string): string {
  const trimmed = userId?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : ANONYMOUS_PREFS_BUCKET;
}

function sanitizePreferences(
  candidate: Partial<NotificationPreferences> | undefined,
): NotificationPreferences {
  if (candidate === undefined) {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
  return {
    remindersEnabled:
      typeof candidate.remindersEnabled === 'boolean'
        ? candidate.remindersEnabled
        : DEFAULT_NOTIFICATION_PREFERENCES.remindersEnabled,
    hideContentOnLockScreen:
      typeof candidate.hideContentOnLockScreen === 'boolean'
        ? candidate.hideContentOnLockScreen
        : DEFAULT_NOTIFICATION_PREFERENCES.hideContentOnLockScreen,
    preferredTimezone:
      typeof candidate.preferredTimezone === 'string' &&
      candidate.preferredTimezone.length > 0
        ? candidate.preferredTimezone
        : null,
    lastKnownTimezone:
      typeof candidate.lastKnownTimezone === 'string' &&
      candidate.lastKnownTimezone.length > 0
        ? candidate.lastKnownTimezone
        : null,
  };
}

function parsePreferencesEnvelope(
  raw: string | null,
): StoredPreferencesEnvelope {
  if (raw === null || raw.trim().length === 0) {
    return { v: 2, byUser: {} };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return { v: 2, byUser: {} };
    }
    const record = parsed as Record<string, unknown>;
    if (
      record.v === 2 &&
      typeof record.byUser === 'object' &&
      record.byUser !== null &&
      !Array.isArray(record.byUser)
    ) {
      const sanitized: Record<string, NotificationPreferences> = {};
      for (const [key, val] of Object.entries(
        record.byUser as Record<string, unknown>,
      )) {
        if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
          sanitized[key] = sanitizePreferences(
            val as Partial<NotificationPreferences>,
          );
        }
      }
      return { v: 2, byUser: sanitized };
    }
    return { v: 2, byUser: {} };
  } catch {
    return { v: 2, byUser: {} };
  }
}

function mapExpoPermissions(
  perms: Notifications.NotificationPermissionsStatus,
): NotificationPermissionStatus {
  if (perms.granted) {
    return 'granted';
  }
  if (perms.canAskAgain === false) {
    return 'blocked';
  }
  return 'denied';
}

export class ExpoNotificationAdapter implements NotificationAdapter {
  private channelInitialized = false;

  private async ensureAndroidChannel(): Promise<void> {
    if (Platform.OS !== 'android' || this.channelInitialized) {
      return;
    }
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Task Reminders',
      description: 'Scheduled reminders for To-Do tasks',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
    this.channelInitialized = true;
  }

  async getPermissionStatus(): Promise<NotificationPermissionStatus> {
    const perms = await Notifications.getPermissionsAsync();
    return mapExpoPermissions(perms);
  }

  async requestPermission(): Promise<NotificationPermissionStatus> {
    await this.ensureAndroidChannel();
    const perms = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    return mapExpoPermissions(perms);
  }

  async scheduleNotification(request: LocalScheduleRequest): Promise<void> {
    await this.ensureAndroidChannel();
    const triggerDate = new Date(
      Math.max(Date.now() + 1000, request.triggerAtMs),
    );
    await Notifications.scheduleNotificationAsync({
      identifier: request.id,
      content: {
        title: request.title,
        body: request.body,
        sound: 'default',
        data: {
          type: 'task_reminder',
          taskId: request.taskId,
          reminderId: request.reminderId,
          occurrenceKey: request.id,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
        ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
      },
    });
  }

  async cancelNotification(id: string): Promise<void> {
    await Notifications.cancelScheduledNotificationAsync(id).catch(
      () => undefined,
    );
    await Notifications.dismissNotificationAsync(id).catch(() => undefined);
  }

  async cancelAllNotifications(): Promise<void> {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync().catch(() => undefined);
  }

  async getInitialNotification(): Promise<NotificationTapPayload | null> {
    const response = await Notifications.getLastNotificationResponseAsync();
    if (response === null) {
      return null;
    }
    const rawData = response.notification.request.content.data;
    return parseAndValidateTapPayload(rawData);
  }

  addTapListener(
    listener: (payload: NotificationTapPayload) => void,
  ): () => void {
    const sub = Notifications.addNotificationResponseReceivedListener(
      response => {
        const validated = parseAndValidateTapPayload(
          response.notification.request.content.data,
        );
        if (validated !== null) {
          listener(validated);
        }
      },
    );
    return () => {
      sub.remove();
    };
  }

  async getPreferences(userId?: string): Promise<NotificationPreferences> {
    const bucket = resolveUserBucket(userId);
    const raw = await AsyncStorage.getItem(PREFS_STORAGE_KEY);
    const envelope = parsePreferencesEnvelope(raw);
    return {
      ...(envelope.byUser[bucket] ?? DEFAULT_NOTIFICATION_PREFERENCES),
    };
  }

  async setPreferences(
    prefs: NotificationPreferences,
    userId?: string,
  ): Promise<void> {
    const bucket = resolveUserBucket(userId);
    const sanitized = sanitizePreferences(prefs);
    const raw = await AsyncStorage.getItem(PREFS_STORAGE_KEY);
    const envelope = parsePreferencesEnvelope(raw);
    envelope.byUser[bucket] = sanitized;
    await AsyncStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(envelope));
  }
}
