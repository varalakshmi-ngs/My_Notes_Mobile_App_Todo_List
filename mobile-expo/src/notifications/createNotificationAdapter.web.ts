import type { NotificationAdapter } from '../../../mobile/src/infrastructure/notifications/notificationAdapter';
import { WebNotificationAdapter } from './webNotificationAdapter';

export function createNotificationAdapter(): NotificationAdapter {
  return new WebNotificationAdapter();
}
