import {
  AuthorizationStatus,
  getInitialNotification,
  getMessaging,
  getToken,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  requestPermission,
} from '@react-native-firebase/messaging';
import { Platform } from 'react-native';
import type { ApiClient } from '../../infrastructure/api/apiClient';
import {
  parseAndValidateTapPayload,
  type NotificationTapPayload,
} from '../../infrastructure/notifications/notificationAdapter';
import { appLogger } from '../logging/logger';
import { deviceIdentityService } from '../security/deviceIdentityService';

class PushMessagingService {
  private tokenRefreshUnsub: (() => void) | null = null;
  private foregroundMessageUnsub: (() => void) | null = null;
  private notificationOpenedUnsub: (() => void) | null = null;

  public async registerDevicePushToken(apiClient: ApiClient): Promise<void> {
    try {
      const messagingInstance = getMessaging();
      const authStatus = await requestPermission(messagingInstance);
      const enabled =
        authStatus === AuthorizationStatus.AUTHORIZED ||
        authStatus === AuthorizationStatus.PROVISIONAL;

      if (!enabled) {
        return;
      }

      const token = await getToken(messagingInstance);
      if (typeof token !== 'string' || token.length === 0) {
        return;
      }

      const metadata = await deviceIdentityService.getDeviceMetadata();
      const platform = Platform.OS === 'ios' ? 'ios' : 'android';
      const provider = platform === 'ios' ? 'apns' : 'fcm';

      await apiClient.requestV1('/devices/push-token', {
        method: 'POST',
        data: {
          deviceId: metadata.installationId,
          platform,
          provider,
          token,
          appVersion: metadata.appVersion,
        },
      });

      appLogger.info({
        event: 'push.token_registered',
        platform,
      });
    } catch (err) {
      appLogger.warn({
        event: 'push.token_registration_skipped',
        error: err,
      });
    }
  }

  public async deregisterDevicePushToken(apiClient: ApiClient): Promise<void> {
    try {
      const installationId =
        await deviceIdentityService.getOrCreateInstallationId();
      await apiClient.requestV1(
        `/devices/push-token/${encodeURIComponent(installationId)}`,
        { method: 'DELETE' },
      );
    } catch {
      // Best-effort during logout
    }
  }

  public attachListeners(options: {
    apiClient: ApiClient;
    onTap: (payload: NotificationTapPayload) => void;
    onForegroundReminderMessage?: (data: Record<string, unknown>) => void;
  }): () => void {
    this.detachListeners();
    const messagingInstance = getMessaging();

    this.tokenRefreshUnsub = onTokenRefresh(
      messagingInstance,
      async (newToken: string) => {
        try {
          const metadata = await deviceIdentityService.getDeviceMetadata();
          const platform = Platform.OS === 'ios' ? 'ios' : 'android';
          await options.apiClient.requestV1('/devices/push-token', {
            method: 'POST',
            data: {
              deviceId: metadata.installationId,
              platform,
              provider: platform === 'ios' ? 'apns' : 'fcm',
              token: newToken,
              appVersion: metadata.appVersion,
            },
          });
        } catch (err) {
          appLogger.warn({ event: 'push.token_refresh_failed', error: err });
        }
      },
    );

    this.foregroundMessageUnsub = onMessage(
      messagingInstance,
      async (remoteMessage) => {
        if (remoteMessage.data !== undefined) {
          options.onForegroundReminderMessage?.(
            remoteMessage.data as Record<string, unknown>,
          );
        }
      },
    );

    this.notificationOpenedUnsub = onNotificationOpenedApp(
      messagingInstance,
      (remoteMessage) => {
        const validated = parseAndValidateTapPayload(remoteMessage.data);
        if (validated !== null) {
          options.onTap(validated);
        }
      },
    );

    void getInitialNotification(messagingInstance)
      .then((remoteMessage) => {
        if (remoteMessage?.data !== undefined) {
          const validated = parseAndValidateTapPayload(remoteMessage.data);
          if (validated !== null) {
            options.onTap(validated);
          }
        }
      })
      .catch(() => undefined);

    return () => this.detachListeners();
  }

  public detachListeners(): void {
    this.tokenRefreshUnsub?.();
    this.tokenRefreshUnsub = null;
    this.foregroundMessageUnsub?.();
    this.foregroundMessageUnsub = null;
    this.notificationOpenedUnsub?.();
    this.notificationOpenedUnsub = null;
  }
}

export const pushMessagingService = new PushMessagingService();
