import React from 'react';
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
import type { TaskDto } from '../../tasks/types/task.types';
import type { ReminderDto } from '../types/reminder.types';

class MockStorage implements SecureSessionStorage {
  public session: StoredRefreshSession | null = {
    refreshToken: 'r0-'.padEnd(64, 'a'),
    refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };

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

class MockNotificationAdapter implements NotificationAdapter {
  public permission: NotificationPermissionStatus = 'denied';
  public nextRequestPermission: NotificationPermissionStatus = 'granted';
  public prefs: NotificationPreferences = {
    ...DEFAULT_NOTIFICATION_PREFERENCES,
  };
  public scheduled: LocalScheduleRequest[] = [];
  public tapListener: ((payload: NotificationTapPayload) => void) | null = null;
  public requestCount = 0;

  async getPermissionStatus() {
    return this.permission;
  }

  async requestPermission() {
    this.requestCount += 1;
    this.permission = this.nextRequestPermission;
    return this.permission;
  }

  async scheduleNotification(req: LocalScheduleRequest) {
    this.scheduled.push(req);
  }

  async cancelNotification(id: string) {
    this.scheduled = this.scheduled.filter(s => s.id !== id);
  }

  async cancelAllNotifications() {
    this.scheduled = [];
  }

  async getInitialNotification() {
    return null;
  }

  addTapListener(listener: (payload: NotificationTapPayload) => void) {
    this.tapListener = listener;
    return () => {
      this.tapListener = null;
    };
  }

  async getPreferences() {
    return { ...this.prefs };
  }

  async setPreferences(next: NotificationPreferences) {
    this.prefs = { ...next };
  }
}

function makeConfig(): InternalAxiosRequestConfig {
  return { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
}

describe('Phase 4 Mobile Reminders, Preferences, Reconciliation & Tap Flow', () => {
  const testEnv = resolveMobileEnvConfig({
    appEnv: 'development',
    isDev: true,
    apiBaseUrl: 'http://localhost:5000',
  });

  const userA = {
    id: 'user-a',
    name: 'User Alpha',
    email: 'alpha@example.com',
    isVerified: false,
    status: 'active' as const,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const taskA: TaskDto = {
    id: '674f00000000000000000101',
    title: 'Submit compliance report',
    description: 'Private description',
    category: 'Work',
    priority: 'high',
    status: 'pending',
    dueDate: '2026-12-10T10:00:00.000Z',
    completedAt: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  it('creates, edits with 409 conflict recovery, reconciles local alerts, handles notification taps, and deletes', async () => {
    const storage = new MockStorage();
    const notifAdapter = new MockNotificationAdapter();
    let currentReminder: ReminderDto | null = null;
    const idempotencyKeys: string[] = [];
    let failFirstEditWith409 = true;

    const adapter: AxiosAdapter = async config => {
      const url = config.url ?? '';
      const method = (config.method ?? 'GET').toUpperCase();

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
              accessToken: 'jwt-user-a',
              refreshToken: 'r1-'.padEnd(64, 'b'),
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

      if (url.endsWith('/tasks') && method === 'GET') {
        const params = (config.params ?? {}) as Record<string, unknown>;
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
              ...(params.includeSummary === 'true'
                ? {
                    summary: {
                      total: 1,
                      byStatus: { pending: 1, in_progress: 0, completed: 0 },
                      overdueCount: 0,
                      overduePreview: [],
                    },
                  }
                : {}),
            },
          },
        };
      }

      if (url.endsWith(`/tasks/${taskA.id}`) && method === 'GET') {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { success: true, message: 'OK', data: { task: taskA } },
        };
      }

      if (url.endsWith('/reminders') && method === 'GET') {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              items: currentReminder ? [currentReminder] : [],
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

      if (url.endsWith('/reminders') && method === 'POST') {
        const key = String(config.headers?.['Idempotency-Key'] ?? '');
        idempotencyKeys.push(key);
        const body = JSON.parse(String(config.data ?? '{}')) as {
          taskId?: string | null;
          title?: string | null;
          scheduledAt: string;
          timezone: string;
          repeatRule: string;
        };
        currentReminder = {
          id: '674f00000000000000000301',
          taskId: body.taskId ?? null,
          title: body.title ?? null,
          taskTitle: body.taskId ? taskA.title : null,
          scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
          timezone: body.timezone,
          anchorLocalDateTime: '2026-12-10T09:00',
          repeatRule: body.repeatRule,
          status: 'scheduled',
          lastTriggeredAt: null,
          cancelReason: null,
          lastErrorCode: null,
          lastErrorAt: null,
          version: 1,
          createdAt: '2026-12-03T10:00:00.000Z',
          updatedAt: '2026-12-03T10:00:00.000Z',
        };
        return {
          status: 201,
          statusText: 'Created',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Created',
            data: { reminder: currentReminder },
          },
        };
      }

      if (
        url.endsWith('/reminders/674f00000000000000000301') &&
        method === 'GET'
      ) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              reminder: currentReminder,
              latestOccurrence: {
                id: '674f00000000000000000401',
                status: 'scheduled',
                reminderVersion: currentReminder?.version ?? 1,
                scheduledFor:
                  currentReminder?.scheduledAt ?? '2026-12-10T09:00:00.000Z',
                attemptCount: 0,
                maxAttempts: 5,
                nextAttemptAt: null,
                sentAt: null,
                deliveryOutcome: null,
                lastErrorCode: null,
                cancelReason: null,
              },
            },
          },
        };
      }

      if (
        url.endsWith('/reminders/674f00000000000000000301') &&
        method === 'PATCH'
      ) {
        if (failFirstEditWith409) {
          failFirstEditWith409 = false;
          currentReminder = { ...currentReminder!, version: 2 };
          throw new AxiosError(
            'Conflict',
            'ERR_BAD_REQUEST',
            config,
            undefined,
            {
              status: 409,
              statusText: 'Conflict',
              headers: {},
              config: makeConfig(),
              data: {
                success: false,
                message: 'Reminder has changed; reload and try again',
                error: { code: 'VERSION_CONFLICT' },
                requestId: 'req-rem-409',
              },
            },
          );
        }
        currentReminder = {
          ...currentReminder!,
          repeatRule: 'DAILY',
          version: 3,
        };
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Updated',
            data: { reminder: currentReminder },
          },
        };
      }

      if (
        url.endsWith('/reminders/674f00000000000000000301') &&
        method === 'DELETE'
      ) {
        expect(config.headers?.['If-Match']).toBe('"3"');
        currentReminder = null;
        return {
          status: 204,
          statusText: 'No Content',
          headers: {},
          config,
          data: '',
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

      throw new Error(`Unexpected ${method} ${url}`);
    };

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const queryClient = createAppQueryClient();
    const { getByTestId, getByText } = await render(
      <AppProviders
        client={client}
        storage={storage}
        queryClient={queryClient}
        notificationAdapter={notifAdapter}
      >
        <AppNavigator />
      </AppProviders>,
    );

    // Dashboard renders upcoming reminders empty state initially
    await waitFor(() => {
      expect(getByTestId('dashboard-upcoming-reminders')).toBeTruthy();
      expect(getByTestId('dashboard-no-reminders')).toBeTruthy();
    });
    // Permission was NOT prompted on cold launch
    expect(notifAdapter.requestCount).toBe(0);

    // Navigate to ReminderList -> shows permission banner -> go to Editor
    await fireEvent.press(getByTestId('dashboard-view-reminders-btn'));
    await waitFor(() => {
      expect(getByTestId('reminder-list-screen')).toBeTruthy();
      expect(getByTestId('permission-banner')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('reminder-list-create-btn'));
    await waitFor(() => {
      expect(getByTestId('reminder-editor-screen')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('reminder-mode-task'));
    await fireEvent.press(getByTestId('reminder-date-input'));
    await fireEvent.press(getByTestId('reminder-date-input-today'));
    await fireEvent.press(getByTestId('reminder-time-input'));
    await fireEvent.press(getByTestId('reminder-time-input-hour-9'));
    await fireEvent.press(getByTestId('reminder-time-input-period-am'));
    await fireEvent.press(getByTestId('reminder-time-input-minute-00'));
    await fireEvent.press(getByTestId('reminder-time-input-confirm'));
    await fireEvent.changeText(
      getByTestId('reminder-timezone-input'),
      'Asia/Kolkata',
    );
    await fireEvent.press(getByTestId('repeat-option-DAILY'));
    await fireEvent.press(getByTestId('reminder-submit-btn'));

    // Meaningful interaction requested notification permission & scheduled local notification
    await waitFor(() => {
      expect(getByTestId('reminder-list-screen')).toBeTruthy();
      expect(
        getByTestId('reminder-card-674f00000000000000000301'),
      ).toBeTruthy();
    });
    expect(notifAdapter.requestCount).toBe(1);
    expect(idempotencyKeys).toHaveLength(1);
    expect(notifAdapter.scheduled).toHaveLength(1);

    // Edit -> 409 conflict -> reload latest v2 -> save v3
    await fireEvent.press(
      getByTestId('reminder-card-674f00000000000000000301'),
    );
    await waitFor(() => {
      expect(getByTestId('reminder-editor-screen')).toBeTruthy();
      expect(getByTestId('reminder-occurrence-summary')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('reminder-submit-btn'));
    await waitFor(() => {
      expect(getByTestId('reminder-editor-error')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('reminder-editor-error-retry'));
    await waitFor(() => {
      expect(getByText('Save Reminder (v2)')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('reminder-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('reminder-list-screen')).toBeTruthy();
    });

    // Simulate OS notification tap -> validated deep link navigates to TaskDetail
    await act(async () => {
      notifAdapter.tapListener?.({
        type: 'task_reminder',
        taskId: taskA.id,
        reminderId: '674f00000000000000000301',
      });
    });

    await waitFor(() => {
      expect(getByTestId('task-detail-screen')).toBeTruthy();
      expect(getByTestId('detail-title').props.children).toBe(
        'Submit compliance report',
      );
    });

    // Navigate from TaskDetail to reminder edit and delete with confirmation dialog
    await fireEvent.press(
      getByTestId(`reminder-card-674f00000000000000000301`),
    );
    await waitFor(() => {
      expect(getByTestId('reminder-editor-screen')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('reminder-delete-btn'));
    await waitFor(() => {
      expect(getByTestId('reminder-delete-confirm-dialog')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('reminder-confirm-delete-btn'));

    await waitFor(() => {
      expect(getByTestId('task-detail-screen')).toBeTruthy();
    });
  });

  it('creates and edits a standalone normal reminder without linking a task', async () => {
    const storage = new MockStorage();
    const notifAdapter = new MockNotificationAdapter();
    let standaloneReminder: ReminderDto | null = null;

    const adapter: AxiosAdapter = async config => {
      const url = config.url ?? '';
      const method = (config.method ?? 'GET').toUpperCase();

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
              accessToken: 'jwt-standalone',
              refreshToken: 'r1-'.padEnd(64, 'b'),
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
      if (url.endsWith('/tasks') && method === 'GET') {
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
                sort: 'createdAt_desc',
              },
              summary: {
                total: 0,
                byStatus: { pending: 0, in_progress: 0, completed: 0 },
                overdueCount: 0,
                overduePreview: [],
              },
            },
          },
        };
      }
      if (url.endsWith('/reminders') && method === 'GET') {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              items: standaloneReminder ? [standaloneReminder] : [],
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
      if (url.endsWith('/reminders') && method === 'POST') {
        const body = JSON.parse(String(config.data ?? '{}')) as {
          taskId?: string | null;
          title?: string | null;
          timezone: string;
          repeatRule: string;
        };
        expect(body.taskId ?? null).toBeNull();
        expect(body.title).toBe('Hydration break');
        standaloneReminder = {
          id: '674f00000000000000000501',
          taskId: null,
          title: body.title ?? null,
          taskTitle: null,
          scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
          timezone: body.timezone,
          anchorLocalDateTime: '2026-12-10T10:00',
          repeatRule: body.repeatRule,
          status: 'scheduled',
          lastTriggeredAt: null,
          cancelReason: null,
          lastErrorCode: null,
          lastErrorAt: null,
          version: 1,
          createdAt: '2026-12-03T10:00:00.000Z',
          updatedAt: '2026-12-03T10:00:00.000Z',
        };
        return {
          status: 201,
          statusText: 'Created',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Created',
            data: { reminder: standaloneReminder },
          },
        };
      }
      if (
        url.endsWith('/reminders/674f00000000000000000501') &&
        method === 'GET'
      ) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: { reminder: standaloneReminder, latestOccurrence: null },
          },
        };
      }
      if (
        url.endsWith('/reminders/674f00000000000000000501') &&
        method === 'PATCH'
      ) {
        const body = JSON.parse(String(config.data ?? '{}')) as {
          title?: string;
        };
        standaloneReminder = {
          ...standaloneReminder!,
          title: body.title ?? standaloneReminder!.title,
          version: 2,
        };
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Updated',
            data: { reminder: standaloneReminder },
          },
        };
      }
      throw new Error(`Unexpected ${method} ${url}`);
    };

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const queryClient = createAppQueryClient();
    const { getByTestId, getByText } = await render(
      <AppProviders
        client={client}
        storage={storage}
        queryClient={queryClient}
        notificationAdapter={notifAdapter}
      >
        <AppNavigator />
      </AppProviders>,
    );

    await fireEvent.press(getByTestId('tab-reminders'));
    await waitFor(() => {
      expect(getByTestId('reminder-list-screen')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('reminder-list-create-btn'));
    await waitFor(() => {
      expect(getByTestId('reminder-editor-screen')).toBeTruthy();
    });

    await fireEvent.changeText(
      getByTestId('reminder-title-input'),
      'Hydration break',
    );
    await fireEvent.press(getByTestId('reminder-date-input'));
    await fireEvent.press(getByTestId('reminder-date-input-today'));
    await fireEvent.press(getByTestId('reminder-time-input'));
    await fireEvent.press(getByTestId('reminder-time-input-hour-10'));
    await fireEvent.press(getByTestId('reminder-time-input-period-am'));
    await fireEvent.press(getByTestId('reminder-time-input-minute-00'));
    await fireEvent.press(getByTestId('reminder-time-input-confirm'));
    await fireEvent.press(getByTestId('reminder-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('reminder-list-screen')).toBeTruthy();
      expect(getByText('Hydration break')).toBeTruthy();
    });

    await fireEvent.press(
      getByTestId('reminder-card-674f00000000000000000501'),
    );
    await waitFor(() => {
      expect(getByTestId('reminder-title-input')).toBeTruthy();
    });
    await fireEvent.changeText(
      getByTestId('reminder-title-input'),
      'Evening hydration break',
    );
    await fireEvent.press(getByTestId('reminder-submit-btn'));
    await waitFor(() => {
      expect(getByText('Evening hydration break')).toBeTruthy();
    });
  });

  it('updates NotificationPreferences and handles denied permission state safely', async () => {
    const storage = new MockStorage();
    const notifAdapter = new MockNotificationAdapter();
    notifAdapter.nextRequestPermission = 'blocked';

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
              accessToken: 'jwt-user-a',
              refreshToken: 'r1-'.padEnd(64, 'b'),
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
      if (url.includes('/tasks') || url.includes('/reminders')) {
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
                sort: 'createdAt_desc',
              },
              summary: {
                total: 0,
                byStatus: { pending: 0, in_progress: 0, completed: 0 },
                overdueCount: 0,
                overduePreview: [],
              },
            },
          },
        };
      }
      throw new Error(`Unexpected ${url}`);
    };

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const queryClient = createAppQueryClient();
    const { getByTestId, getByText } = await render(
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
      expect(getByTestId('notification-preferences-screen')).toBeTruthy();
      expect(getByTestId('pref-permission-status')).toBeTruthy();
      expect(getByText('denied')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('pref-request-permission-btn'));
    await waitFor(() => {
      expect(getByText('blocked')).toBeTruthy();
    });

    await fireEvent.changeText(
      getByTestId('pref-timezone-input'),
      'Europe/London',
    );
    await fireEvent.press(getByTestId('pref-save-btn'));

    await waitFor(() => {
      expect(getByTestId('app-toast-message')).toBeTruthy();
    });
    expect(notifAdapter.prefs.preferredTimezone).toBe('Europe/London');
  });
});
