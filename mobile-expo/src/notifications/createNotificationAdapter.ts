import type { NotificationAdapter } from '../../../mobile/src/infrastructure/notifications/notificationAdapter';
import { ExpoNotificationAdapter } from './expoNotificationAdapter';

export function createNotificationAdapter(): NotificationAdapter {
  return new ExpoNotificationAdapter();
}
