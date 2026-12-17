import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { getDeviceTimezone } from '../../shared/utils/dateTime';
import {
  defaultNotificationAdapter,
  type NotificationAdapter,
  type NotificationTapPayload,
} from './notificationAdapter';

export interface UseNotificationLifecycleOptions {
  isAuthenticated: boolean;
  adapter?: NotificationAdapter;
  onNotificationTap: (payload: NotificationTapPayload) => void;
  onTimezoneOrForegroundResume?: () => void;
}

export function useNotificationLifecycle({
  isAuthenticated,
  adapter = defaultNotificationAdapter,
  onNotificationTap,
  onTimezoneOrForegroundResume,
}: UseNotificationLifecycleOptions): void {
  const lastTimezoneRef = useRef<string>(getDeviceTimezone());
  const tapHandlerRef = useRef(onNotificationTap);
  const resumeHandlerRef = useRef(onTimezoneOrForegroundResume);

  tapHandlerRef.current = onNotificationTap;
  resumeHandlerRef.current = onTimezoneOrForegroundResume;

  useEffect(() => {
    let cancelled = false;

    adapter
      .getInitialNotification()
      .then(initial => {
        if (!cancelled && initial !== null) {
          tapHandlerRef.current(initial);
        }
      })
      .catch(() => undefined);

    const unsubscribeTap = adapter.addTapListener(payload => {
      tapHandlerRef.current(payload);
    });

    if (!isAuthenticated) {
      return () => {
        cancelled = true;
        unsubscribeTap();
      };
    }

    const appStateSub = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'active') {
          const currentTz = getDeviceTimezone();
          const tzChanged = currentTz !== lastTimezoneRef.current;
          lastTimezoneRef.current = currentTz;
          if (tzChanged || resumeHandlerRef.current !== undefined) {
            resumeHandlerRef.current?.();
          }
        }
      },
    );

    return () => {
      cancelled = true;
      unsubscribeTap();
      appStateSub.remove();
    };
  }, [adapter, isAuthenticated]);
}
