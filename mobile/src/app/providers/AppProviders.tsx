import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import {
  NavigationContainer,
  useNavigationContainerRef,
  type LinkingOptions,
} from '@react-navigation/native';
import {
  QueryClientProvider,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '../../features/auth/hooks/useAuth';
import { NotificationInboxProvider } from '../../features/notifications/useNotificationInbox';
import { createReminderService } from '../../features/reminders/services/reminderService';
import type { ApiClient } from '../../infrastructure/api/apiClient';
import type { SessionManager } from '../../infrastructure/auth/sessionManager';
import {
  defaultNotificationAdapter,
  type NotificationAdapter,
  type NotificationTapPayload,
} from '../../infrastructure/notifications/notificationAdapter';
import { NotificationAdapterProvider } from '../../infrastructure/notifications/NotificationAdapterContext';
import { reconcileLocalReminderSchedules } from '../../infrastructure/notifications/scheduleReconciler';
import { useNotificationLifecycle } from '../../infrastructure/notifications/useNotificationLifecycle';
import { createAppQueryClient } from '../../infrastructure/query/queryClient';
import type { SecureSessionStorage } from '../../infrastructure/storage/secureSessionStorage';
import { ToastProvider } from '../../shared/components/ToastProvider';
import type { AppStackParamList } from '../AppNavigator';

export interface AppProvidersProps {
  children: ReactNode;
  client?: ApiClient;
  storage?: SecureSessionStorage;
  sessionManager?: SessionManager;
  queryClient?: QueryClient;
  notificationAdapter?: NotificationAdapter;
  skipInitialBootstrap?: boolean;
}

const WEB_LINKING: LinkingOptions<AppStackParamList> = {
  prefixes: ['/'],
  config: {
    screens: {
      Bootstrap: '',
      SignIn: 'sign-in',
      Register: 'register',
      ForgotPassword: 'forgot-password',
      ResetPassword: 'reset-password',
      DevHealth: 'dev-health',
      MainTabs: {
        path: '',
        screens: {
          HomeTab: 'home',
          TasksTab: 'tasks',
          RemindersTab: 'reminders',
          ProfileTab: 'profile',
        },
      },
      TaskDetail: 'tasks/:taskId',
      TaskForm: 'task-form',
      ReminderList: 'task-reminders',
      ReminderEditor: 'reminder-editor',
      Notifications: 'notifications-inbox',
      NotificationPreferences: 'notifications',
      SignedInDevices: 'signed-in-devices',
    },
  } as unknown as LinkingOptions<AppStackParamList>['config'],
};

function NotificationLifecycleBridge({
  navRef,
  adapter,
}: {
  navRef: ReturnType<typeof useNavigationContainerRef<AppStackParamList>>;
  adapter: NotificationAdapter;
}) {
  const { status, user, client } = useAuth();
  const queryClient = useQueryClient();
  const isAuthenticated = status === 'authenticated' && user !== null;
  const pendingTapRef = useRef<NotificationTapPayload | null>(null);

  const navigateToTapTarget = useCallback(
    (payload: NotificationTapPayload) => {
      if (!isAuthenticated || !navRef.isReady()) {
        pendingTapRef.current = payload;
        return;
      }
      pendingTapRef.current = null;
      if (payload.taskId !== null) {
        navRef.navigate('TaskDetail', { taskId: payload.taskId });
      } else {
        navRef.navigate('ReminderEditor', {
          mode: 'edit',
          reminderId: payload.reminderId,
        });
      }
    },
    [isAuthenticated, navRef],
  );

  useEffect(() => {
    if (!isAuthenticated || pendingTapRef.current === null) {
      return;
    }
    const timer = setTimeout(() => {
      if (pendingTapRef.current !== null && navRef.isReady()) {
        const queued = pendingTapRef.current;
        pendingTapRef.current = null;
        if (queued.taskId !== null) {
          navRef.navigate('TaskDetail', { taskId: queued.taskId });
        } else {
          navRef.navigate('ReminderEditor', {
            mode: 'edit',
            reminderId: queued.reminderId,
          });
        }
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [isAuthenticated, navRef]);

  const handleForegroundOrTimezoneChange = useCallback(() => {
    if (!isAuthenticated || user === null) {
      return;
    }
    const service = createReminderService(client);
    service
      .fetchRemindersPage({
        status: 'scheduled',
        sort: 'scheduledAt_asc',
        limit: 50,
      })
      .then(page =>
        reconcileLocalReminderSchedules({
          adapter,
          reminders: page.items,
          userId: user.id,
        }),
      )
      .then(() =>
        queryClient.invalidateQueries({ queryKey: ['reminders', user.id] }),
      )
      .catch(() => undefined);
  }, [adapter, client, isAuthenticated, queryClient, user]);

  useNotificationLifecycle({
    isAuthenticated,
    adapter,
    onNotificationTap: navigateToTapTarget,
    onTimezoneOrForegroundResume: handleForegroundOrTimezoneChange,
  });

  return null;
}

function ToastShell({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  return (
    <ToastProvider hasTabBar={status === 'authenticated'}>
      {children}
    </ToastProvider>
  );
}

export function AppProviders({
  children,
  client,
  storage,
  sessionManager,
  queryClient,
  notificationAdapter = defaultNotificationAdapter,
  skipInitialBootstrap,
}: AppProvidersProps) {
  const resolvedQueryClient = useMemo(
    () => queryClient ?? createAppQueryClient(),
    [queryClient],
  );
  const navRef = useNavigationContainerRef<AppStackParamList>();
  const enableWebLinking =
    Platform.OS === 'web' &&
    typeof (globalThis as { location?: unknown }).location !== 'undefined';

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={resolvedQueryClient}>
        <NotificationAdapterProvider adapter={notificationAdapter}>
          <AuthProvider
            client={client}
            storage={storage}
            sessionManager={sessionManager}
            notificationAdapter={notificationAdapter}
            skipInitialBootstrap={skipInitialBootstrap}
          >
            <ToastShell>
              <NotificationInboxProvider>
                <NavigationContainer
                  ref={navRef}
                  linking={
                    enableWebLinking
                      ? (WEB_LINKING as unknown as LinkingOptions<AppStackParamList>)
                      : undefined
                  }
                  documentTitle={{
                    formatter: options =>
                      options?.title && options.title !== 'To-Do'
                        ? `${options.title} · To-Do`
                        : 'To-Do',
                  }}
                >
                  <NotificationLifecycleBridge
                    navRef={navRef}
                    adapter={notificationAdapter}
                  />
                  {children}
                </NavigationContainer>
              </NotificationInboxProvider>
            </ToastShell>
          </AuthProvider>
        </NotificationAdapterProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
