import React from 'react';
import { Linking, NativeModules } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { AppNavigator } from '../../../app/AppNavigator';
import { AppProviders } from '../../../app/providers/AppProviders';
import { ApiClient } from '../../../infrastructure/api/apiClient';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NativeNotificationAdapter,
  type LocalScheduleRequest,
  type NotificationAdapter,
  type NotificationPermissionStatus,
  type NotificationPreferences,
  type NotificationTapPayload,
} from '../../../infrastructure/notifications/notificationAdapter';
import { createAppQueryClient } from '../../../infrastructure/query/queryClient';
import type {
  SecureSessionStorage,
  SecureStorageResult,
} from '../../../infrastructure/storage/secureSessionStorage';
import { resolveMobileEnvConfig } from '../../../shared/constants/env';
import type { StoredRefreshSession } from '../../auth/types/auth.types';
import type { ReminderDto } from '../../reminders/types/reminder.types';
import type { TaskDto } from '../../tasks/types/task.types';

class MockStorage implements SecureSessionStorage {
  public session: StoredRefreshSession | null = null;

  constructor(initial: StoredRefreshSession | null = null) {
    this.session = initial;
  }

  async getRefreshSession(): Promise<
    SecureStorageResult<StoredRefreshSession | null>
  > {
    return { ok: true, value: this.session };
  }

  async saveRefreshSession(
    session: StoredRefreshSession,
  ): Promise<SecureStorageResult<void>> {
    this.session = session;
    return { ok: true, value: undefined };
  }

  async clearRefreshSession(): Promise<SecureStorageResult<void>> {
    this.session = null;
    return { ok: true, value: undefined };
  }
}

class UserScopedMockNotificationAdapter implements NotificationAdapter {
  public permission: NotificationPermissionStatus = 'granted';
  public prefsByUser: Record<string, NotificationPreferences> = {};
  public scheduled: LocalScheduleRequest[] = [];
  public cancelAllCalls = 0;
  public initialTap: NotificationTapPayload | null = null;
  public tapListeners = new Set<(payload: NotificationTapPayload) => void>();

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

  async getInitialNotification() {
    const next = this.initialTap;
    this.initialTap = null;
    return next;
  }

  addTapListener(listener: (payload: NotificationTapPayload) => void) {
    this.tapListeners.add(listener);
    return () => {
      this.tapListeners.delete(listener);
    };
  }

  async getPreferences(userId?: string) {
    const key = userId ?? '__default__';
    return { ...(this.prefsByUser[key] ?? DEFAULT_NOTIFICATION_PREFERENCES) };
  }

  async setPreferences(next: NotificationPreferences, userId?: string) {
    const key = userId ?? '__default__';
    this.prefsByUser[key] = { ...next };
  }
}

function makeConfig(): InternalAxiosRequestConfig {
  return { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
}

describe('Phase 5 Profile/Settings, Isolation, Deep-Link, Task Cancel & 500+ Virtualization', () => {
  const testEnv = resolveMobileEnvConfig({
    appEnv: 'development',
    isDev: true,
    apiBaseUrl: 'http://localhost:5000',
  });

  const userA = {
    id: 'user-a',
    name: 'User Alpha',
    email: 'alpha@example.com',
    phone: '+919876543210',
    isVerified: false,
    status: 'active' as const,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const userB = {
    id: 'user-b',
    name: 'User Beta',
    email: 'beta@example.com',
    isVerified: true,
    status: 'active' as const,
    createdAt: '2026-12-02T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
  };

  const taskA: TaskDto = {
    id: '674f00000000000000000101',
    title: 'Quarterly audit prep',
    description: 'Confidential details',
    category: 'Finance',
    priority: 'high',
    status: 'pending',
    dueDate: '2026-12-20T10:00:00.000Z',
    completedAt: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  it('isolates per-user notification preferences inside NativeNotificationAdapter across accounts', async () => {
    let persistedJson: string | null = null;
    NativeModules.NuhvinNotificationBridge = {
      getPermissionStatus: async () => 'granted',
      requestPermission: async () => 'granted',
      scheduleNotification: async () => undefined,
      cancelNotification: async () => undefined,
      cancelAllNotifications: async () => undefined,
      getInitialNotification: async () => null,
      getPreferences: async () => persistedJson,
      setPreferences: async (json: string) => {
        persistedJson = json;
      },
    };

    try {
      const adapter = new NativeNotificationAdapter();
      await adapter.setPreferences(
        {
          remindersEnabled: false,
          hideContentOnLockScreen: false,
          preferredTimezone: 'America/New_York',
          lastKnownTimezone: 'UTC',
        },
        'user-a',
      );

      // User B must start with privacy-safe defaults, never User A's unmasked setting or timezone
      const userBPrefs = await adapter.getPreferences('user-b');
      expect(userBPrefs).toEqual(DEFAULT_NOTIFICATION_PREFERENCES);
      expect(userBPrefs.hideContentOnLockScreen).toBe(true);
      expect(userBPrefs.preferredTimezone).toBeNull();

      // User A retains their saved preferences
      const userAPrefs = await adapter.getPreferences('user-a');
      expect(userAPrefs.hideContentOnLockScreen).toBe(false);
      expect(userAPrefs.preferredTimezone).toBe('America/New_York');
      expect(userAPrefs.remindersEnabled).toBe(false);
    } finally {
      delete NativeModules.NuhvinNotificationBridge;
    }
  });

  it('displays Profile/Settings identity, handles offline refresh & retry, blocked OS settings recovery, privacy toggle, timezone override, and logout isolation', async () => {
    const storage = new MockStorage({
      refreshToken: 'ra-'.padEnd(64, 'a'),
      refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    const notifAdapter = new UserScopedMockNotificationAdapter();
    notifAdapter.permission = 'blocked';
    const openSettingsSpy = jest
      .spyOn(Linking, 'openSettings')
      .mockResolvedValue();

    let currentJwt = 'jwt-user-a';
    let failNextMe = false;
    const activeReminders: ReminderDto[] = [
      {
        id: '674f00000000000000000301',
        taskId: taskA.id,
        title: null,
        taskTitle: taskA.title,
        scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
        timezone: 'Asia/Kolkata',
        anchorLocalDateTime: '2026-12-10T09:00',
        repeatRule: 'DAILY',
        status: 'scheduled',
        lastTriggeredAt: null,
        cancelReason: null,
        lastErrorCode: null,
        lastErrorAt: null,
        version: 1,
        createdAt: '2026-12-03T10:00:00.000Z',
        updatedAt: '2026-12-03T10:00:00.000Z',
      },
    ];

    const adapter: AxiosAdapter = async config => {
      const url = config.url ?? '';
      if (url.endsWith('/auth/refresh')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Refreshed',
            data: {
              accessToken: currentJwt,
              refreshToken: 'rb-'.padEnd(64, 'b'),
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            },
          },
        };
      }
      if (url.endsWith('/auth/me')) {
        if (failNextMe) {
          failNextMe = false;
          throw new AxiosError('Network Error', 'ERR_NETWORK', config);
        }
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: { user: currentJwt === 'jwt-user-a' ? userA : userB },
          },
        };
      }
      if (url.endsWith('/auth/login')) {
        currentJwt = 'jwt-user-b';
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Signed in',
            data: {
              user: userB,
              accessToken: currentJwt,
              refreshToken: 'rc-'.padEnd(64, 'c'),
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            },
          },
        };
      }
      if (url.endsWith('/auth/logout')) {
        return {
          status: 204,
          statusText: 'No Content',
          headers: {},
          config,
          data: '',
        };
      }
      if (url.includes('/tasks')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              items: currentJwt === 'jwt-user-a' ? [taskA] : [],
              page: {
                limit: 20,
                hasMore: false,
                nextCursor: null,
                sort: 'createdAt_desc',
              },
              summary: {
                total: currentJwt === 'jwt-user-a' ? 1 : 0,
                byStatus: {
                  pending: currentJwt === 'jwt-user-a' ? 1 : 0,
                  in_progress: 0,
                  completed: 0,
                },
                overdueCount: 0,
                overduePreview: [],
              },
            },
          },
        };
      }
      if (url.includes('/reminders')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              items: currentJwt === 'jwt-user-a' ? activeReminders : [],
              page: {
                limit: 20,
                hasMore: false,
                nextCursor: null,
                sort: 'scheduledAt_asc',
              },
            },
          },
        };
      }
      throw new Error(`Unexpected ${url}`);
    };

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const queryClient = createAppQueryClient();
    const { getByTestId, getByText, queryByTestId } = await render(
      <AppProviders
        client={client}
        storage={storage}
        queryClient={queryClient}
        notificationAdapter={notifAdapter}
      >
        <AppNavigator />
      </AppProviders>,
    );

    await waitFor(() => {
      expect(getByTestId('tab-profile')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('tab-profile'));
    await waitFor(() => {
      expect(getByTestId('profile-settings-screen')).toBeTruthy();
      expect(getByTestId('profile-name').props.children).toBe('User Alpha');
      expect(getByTestId('profile-email').props.children).toBe(
        'alpha@example.com',
      );
      expect(getByTestId('profile-phone').props.children).toBe('+919876543210');
      expect(getByText('blocked')).toBeTruthy();
    });

    // Offline refresh -> ErrorState -> retry succeeds with toast
    failNextMe = true;
    await fireEvent.press(getByTestId('profile-refresh-btn'));
    await waitFor(() => {
      expect(getByTestId('profile-error')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('profile-error-retry'));
    await waitFor(() => {
      expect(getByTestId('app-toast-message')).toBeTruthy();
    });

    // Blocked OS permission -> Open OS Settings -> return with permission granted -> Refresh
    await fireEvent.press(getByTestId('pref-open-settings-btn'));
    expect(openSettingsSpy).toHaveBeenCalled();

    notifAdapter.permission = 'granted';
    await fireEvent.press(getByTestId('pref-refresh-permission-btn'));
    await waitFor(() => {
      expect(getByText('granted')).toBeTruthy();
    });
    // Masked privacy default applies immediately on schedule reconciliation
    expect(notifAdapter.scheduled).toHaveLength(1);
    expect(notifAdapter.scheduled[0]?.body).toBe(
      'You have a scheduled task reminder due.',
    );

    // Unmask lock-screen content & set timezone override for User A
    await fireEvent(getByTestId('pref-privacy-switch'), 'valueChange', false);
    await fireEvent.changeText(
      getByTestId('pref-timezone-input'),
      'Europe/London',
    );
    await fireEvent.press(getByTestId('pref-save-btn'));

    await waitFor(() => {
      expect(getByTestId('app-toast-message')).toBeTruthy();
      expect(getByTestId('pref-effective-tz-label').props.children).toContain(
        'Europe/London',
      );
    });
    expect(notifAdapter.scheduled[0]?.body).toBe('Quarterly audit prep');
    expect(notifAdapter.prefsByUser['user-a']?.preferredTimezone).toBe(
      'Europe/London',
    );

    // Sign out from ProfileSettings -> clears local alarms and gates protected routes
    await fireEvent.press(getByTestId('profile-signout-btn'));
    await waitFor(() => {
      expect(getByTestId('signin-screen')).toBeTruthy();
    });
    expect(queryByTestId('profile-settings-screen')).toBeNull();
    expect(notifAdapter.scheduled).toHaveLength(0);

    // Sign in as User B -> User B gets default masked privacy, default timezone, and clean 'Not added' phone state
    await fireEvent.changeText(
      getByTestId('signin-email-input'),
      'beta@example.com',
    );
    await fireEvent.changeText(
      getByTestId('signin-password-input'),
      'Password123',
    );
    await fireEvent.press(getByTestId('signin-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('tab-profile')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('tab-profile'));
    await waitFor(() => {
      expect(getByTestId('profile-name').props.children).toBe('User Beta');
      expect(getByTestId('profile-phone').props.children).toBe('Not added');
      expect(getByTestId('pref-privacy-switch').props.value).toBe(true);
      expect(getByTestId('pref-saved-tz-label').props.children).toContain(
        'Follow device default',
      );
    });

    openSettingsSpy.mockRestore();
  });

  it('queues notification tap while signed out, navigates after sign-in, handles 404 foreign/deleted task, and cancels local alarms when a task completes', async () => {
    const storage = new MockStorage(null);
    const notifAdapter = new UserScopedMockNotificationAdapter();
    notifAdapter.initialTap = {
      type: 'task_reminder',
      taskId: '674f00000000000000000999', // Missing or owned by another account
      reminderId: '674f00000000000000000399',
    };

    let taskCompleted = false;
    let activeReminders: ReminderDto[] = [
      {
        id: '674f00000000000000000301',
        taskId: taskA.id,
        title: null,
        taskTitle: taskA.title,
        scheduledAt: new Date(Date.now() + 3_600_000).toISOString(),
        timezone: 'UTC',
        anchorLocalDateTime: '2026-12-10T09:00',
        repeatRule: 'NONE',
        status: 'scheduled',
        lastTriggeredAt: null,
        cancelReason: null,
        lastErrorCode: null,
        lastErrorAt: null,
        version: 1,
        createdAt: '2026-12-03T10:00:00.000Z',
        updatedAt: '2026-12-03T10:00:00.000Z',
      },
    ];

    const adapter: AxiosAdapter = async config => {
      const url = config.url ?? '';
      const method = (config.method ?? 'GET').toUpperCase();

      if (url.endsWith('/auth/login')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              user: userA,
              accessToken: 'jwt-user-a',
              refreshToken: 'ra-'.padEnd(64, 'a'),
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            },
          },
        };
      }
      if (url.endsWith('/tasks/674f00000000000000000999') && method === 'GET') {
        throw new AxiosError(
          'Not Found',
          'ERR_BAD_REQUEST',
          config,
          undefined,
          {
            status: 404,
            statusText: 'Not Found',
            headers: {},
            config: makeConfig(),
            data: {
              success: false,
              message: 'Task not found',
              error: { code: 'TASK_NOT_FOUND' },
              requestId: 'req-404-foreign',
            },
          },
        );
      }
      if (url.endsWith(`/tasks/${taskA.id}`) && method === 'GET') {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              task: taskCompleted
                ? { ...taskA, status: 'completed', version: 2 }
                : taskA,
            },
          },
        };
      }
      if (url.endsWith(`/tasks/${taskA.id}/complete`) && method === 'PATCH') {
        taskCompleted = true;
        activeReminders = [];
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Completed',
            data: {
              task: { ...taskA, status: 'completed', version: 2 },
            },
          },
        };
      }
      if (url.includes('/tasks') && method === 'GET') {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              items: [taskA],
              page: {
                limit: 20,
                hasMore: false,
                nextCursor: null,
                sort: 'createdAt_desc',
              },
              summary: {
                total: 1,
                byStatus: { pending: 1, in_progress: 0, completed: 0 },
                overdueCount: 0,
                overduePreview: [],
              },
            },
          },
        };
      }
      if (url.includes('/reminders') && method === 'GET') {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              items: activeReminders,
              page: {
                limit: 20,
                hasMore: false,
                nextCursor: null,
                sort: 'scheduledAt_asc',
              },
            },
          },
        };
      }
      throw new Error(`Unexpected ${method} ${url}`);
    };

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const queryClient = createAppQueryClient();
    const { getByTestId } = await render(
      <AppProviders
        client={client}
        storage={storage}
        queryClient={queryClient}
        notificationAdapter={notifAdapter}
      >
        <AppNavigator />
      </AppProviders>,
    );

    // Starts signed out; initial tap is queued until user signs in
    await waitFor(() => {
      expect(getByTestId('signin-screen')).toBeTruthy();
    });

    await fireEvent.changeText(
      getByTestId('signin-email-input'),
      'alpha@example.com',
    );
    await fireEvent.changeText(
      getByTestId('signin-password-input'),
      'Password123',
    );
    await fireEvent.press(getByTestId('signin-submit-btn'));

    // After sign-in, navigates to deep-linked TaskDetail, receives 404, and offers Back to Home
    await waitFor(() => {
      expect(getByTestId('task-detail-error')).toBeTruthy();
      expect(getByTestId('task-detail-error-secondary')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('task-detail-error-secondary'));
    await waitFor(() => {
      expect(getByTestId('dashboard-screen')).toBeTruthy();
    });

    // Simulate active alarm scheduled for taskA, then tap valid notification -> complete task -> alarm cancels immediately
    await act(async () => {
      await notifAdapter.scheduleNotification({
        id: 'rem_test_v1',
        triggerAtMs: Date.now() + 60_000,
        title: 'Task Reminder',
        body: 'You have a scheduled task reminder due.',
        taskId: taskA.id,
        reminderId: '674f00000000000000000301',
      });
    });
    expect(notifAdapter.scheduled).toHaveLength(1);

    await act(async () => {
      for (const listener of notifAdapter.tapListeners) {
        listener({
          type: 'task_reminder',
          taskId: taskA.id,
          reminderId: '674f00000000000000000301',
        });
      }
    });

    await waitFor(() => {
      expect(getByTestId('task-detail-screen')).toBeTruthy();
      expect(getByTestId('detail-complete-btn')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('detail-complete-btn'));
    await waitFor(() => {
      expect(notifAdapter.scheduled).toHaveLength(0);
    });
  });

  it('virtualizes 520 cached tasks in TaskList FlatList with accessible controls', async () => {
    const storage = new MockStorage({
      refreshToken: 'ra-'.padEnd(64, 'a'),
      refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    const notifAdapter = new UserScopedMockNotificationAdapter();

    const fiveHundredTwentyTasks: TaskDto[] = Array.from(
      { length: 520 },
      (_, idx) => ({
        id: `674f0000000000000001${String(idx).padStart(4, '0')}`,
        title: `Virtual Task #${idx + 1}`,
        description: null,
        category: idx % 2 === 0 ? 'Work' : 'Home',
        priority: idx % 3 === 0 ? 'high' : 'medium',
        status: 'pending',
        dueDate: null,
        completedAt: null,
        version: 1,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-01T10:00:00.000Z',
      }),
    );

    const adapter: AxiosAdapter = async config => {
      const url = config.url ?? '';
      const params = (config.params ?? {}) as Record<string, unknown>;
      if (url.endsWith('/auth/refresh')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              accessToken: 'jwt-user-a',
              refreshToken: 'rb-'.padEnd(64, 'b'),
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            },
          },
        };
      }
      if (url.endsWith('/auth/me')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { success: true, message: 'OK', data: { user: userA } },
        };
      }
      if (url.includes('/tasks')) {
        if (params.includeSummary === 'true') {
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            config,
            data: {
              success: true,
              message: 'OK',
              data: {
                items: [fiveHundredTwentyTasks[0]],
                page: {
                  limit: 1,
                  hasMore: true,
                  nextCursor: 'c1',
                  sort: 'createdAt_desc',
                },
                summary: {
                  total: 520,
                  byStatus: { pending: 520, in_progress: 0, completed: 0 },
                  overdueCount: 0,
                  overduePreview: [],
                },
              },
            },
          };
        }
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              items: fiveHundredTwentyTasks,
              page: {
                limit: 520,
                hasMore: false,
                nextCursor: null,
                sort: 'createdAt_desc',
              },
            },
          },
        };
      }
      if (url.includes('/reminders')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              items: [],
              page: {
                limit: 20,
                hasMore: false,
                nextCursor: null,
                sort: 'scheduledAt_asc',
              },
            },
          },
        };
      }
      throw new Error(`Unexpected ${url}`);
    };

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const queryClient = createAppQueryClient();
    const { getByTestId, queryByTestId } = await render(
      <AppProviders
        client={client}
        storage={storage}
        queryClient={queryClient}
        notificationAdapter={notifAdapter}
      >
        <AppNavigator />
      </AppProviders>,
    );

    await waitFor(() => {
      expect(getByTestId('overview-total-btn')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('overview-total-btn'));

    await waitFor(() => {
      const flatList = getByTestId('task-flatlist');
      expect(flatList.props.data).toHaveLength(520);
    });

    // Virtualized FlatList renders top rows and does not eagerly mount row #520 off-screen
    expect(
      getByTestId(`task-card-${fiveHundredTwentyTasks[0]!.id}`),
    ).toBeTruthy();
    expect(
      queryByTestId(`task-card-${fiveHundredTwentyTasks[519]!.id}`),
    ).toBeNull();
    expect(getByTestId('task-search-input').props.accessibilityLabel).toBe(
      'Search tasks',
    );
  });
});
