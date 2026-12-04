import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type LocalScheduleRequest,
  type NotificationAdapter,
  type NotificationPermissionStatus,
  type NotificationPreferences,
  type NotificationTapPayload,
} from '../../../mobile/src/infrastructure/notifications/notificationAdapter';

const ANONYMOUS_PREFS_BUCKET = '__default__';

function resolveUserBucket(userId?: string): string {
  const trimmed = userId?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : ANONYMOUS_PREFS_BUCKET;
}

/**
 * Web-only no-op notification adapter for browser demos.
 * Phone notifications stay scoped to native Android/iOS builds, while
 * users can still create, edit, and view server-backed reminders in Chrome.
 */
export class WebNotificationAdapter implements NotificationAdapter {
  private readonly prefsByUser = new Map<string, NotificationPreferences>();

  async getPermissionStatus(): Promise<NotificationPermissionStatus> {
    return 'denied';
  }

  async requestPermission(): Promise<NotificationPermissionStatus> {
    return 'denied';
  }

  async scheduleNotification(_request: LocalScheduleRequest): Promise<void> {
    // Device-local OS scheduling runs on native mobile devices only.
  }

  async cancelNotification(_id: string): Promise<void> {
    // No-op on web.
  }

  async cancelAllNotifications(): Promise<void> {
    // No-op on web.
  }

  async getInitialNotification(): Promise<NotificationTapPayload | null> {
    return null;
  }

  addTapListener(
    _listener: (payload: NotificationTapPayload) => void,
  ): () => void {
    return () => undefined;
  }

  async getPreferences(userId?: string): Promise<NotificationPreferences> {
    const bucket = resolveUserBucket(userId);
    return {
      ...(this.prefsByUser.get(bucket) ?? DEFAULT_NOTIFICATION_PREFERENCES),
    };
  }

  async setPreferences(
    prefs: NotificationPreferences,
    userId?: string,
  ): Promise<void> {
    const bucket = resolveUserBucket(userId);
    this.prefsByUser.set(bucket, { ...prefs });
  }
}
