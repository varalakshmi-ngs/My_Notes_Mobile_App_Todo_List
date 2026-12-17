import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { AppNavigator } from '../../app/AppNavigator';
import { AppProviders } from '../../app/providers/AppProviders';
import { ApiClient } from '../../infrastructure/api/apiClient';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type LocalScheduleRequest,
  type NotificationAdapter,
  type NotificationPermissionStatus,
  type NotificationPreferences,
  type NotificationTapPayload,
} from '../../infrastructure/notifications/notificationAdapter';
import { createAppQueryClient } from '../../infrastructure/query/queryClient';
import type {
  SecureSessionStorage,
  SecureStorageResult,
} from '../../infrastructure/storage/secureSessionStorage';
import type { StoredRefreshSession } from '../auth/types/auth.types';
import type { ReminderDto } from '../reminders/types/reminder.types';
import type { TaskDto } from '../tasks/types/task.types';
import { deriveNotificationItems } from './useNotificationInbox';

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

class StubNotificationAdapter implements NotificationAdapter {
  async getPermissionStatus(): Promise<NotificationPermissionStatus> {
    return 'granted';
  }
  async requestPermission(): Promise<NotificationPermissionStatus> {
    return 'granted';
  }
  async scheduleNotification(_req: LocalScheduleRequest): Promise<void> {}
  async cancelNotification(_id: string): Promise<void> {}
  async cancelAllNotifications(): Promise<void> {}
  async getInitialNotification(): Promise<NotificationTapPayload | null> {
    return null;
  }
  addTapListener(
    _listener: (payload: NotificationTapPayload) => void,
  ): () => void {
    return () => {};
  }
  async getPreferences(): Promise<NotificationPreferences> {
    return DEFAULT_NOTIFICATION_PREFERENCES;
  }
  async setPreferences(_prefs: NotificationPreferences): Promise<void> {}
}

function makeOk(
  config: InternalAxiosRequestConfig,
  data: unknown,
  status = 200,
) {
  return {
    data: { success: true, message: 'OK', data },
    status,
    statusText: 'OK',
    headers: new AxiosHeaders(),
    config,
  };
}

function createSampleReminders(): ReminderDto[] {
  const now = Date.now();
  return [
    {
      id: 'rem-sent-1',
      taskId: 'task-1',
      taskTitle: 'Submit report',
      title: 'Submit quarterly report',
      scheduledAt: new Date(now - 120_000).toISOString(),
      timezone: 'UTC',
      anchorLocalDateTime: '2026-12-04T06:00',
      repeatRule: 'NONE',
      status: 'sent',
      lastTriggeredAt: new Date(now - 115_000).toISOString(),
      cancelReason: null,
      lastErrorCode: null,
      lastErrorAt: null,
      version: 2,
      createdAt: new Date(now - 300_000).toISOString(),
      updatedAt: new Date(now - 115_000).toISOString(),
    },
    {
      id: 'rem-due-2',
      taskId: null,
      taskTitle: null,
      title: 'Drink water',
      scheduledAt: new Date(now - 30_000).toISOString(),
      timezone: 'UTC',
      anchorLocalDateTime: '2026-12-04T06:02',
      repeatRule: 'NONE',
      status: 'scheduled',
      lastTriggeredAt: null,
      cancelReason: null,
      lastErrorCode: null,
      lastErrorAt: null,
      version: 1,
      createdAt: new Date(now - 200_000).toISOString(),
      updatedAt: new Date(now - 200_000).toISOString(),
    },
    {
      id: 'rem-future-3',
      taskId: null,
      taskTitle: null,
      title: 'Future reminder',
      scheduledAt: new Date(now + 3_600_000).toISOString(),
      timezone: 'UTC',
      anchorLocalDateTime: '2026-12-04T07:00',
      repeatRule: 'NONE',
      status: 'scheduled',
      lastTriggeredAt: null,
      cancelReason: null,
      lastErrorCode: null,
      lastErrorAt: null,
      version: 1,
      createdAt: new Date(now - 200_000).toISOString(),
      updatedAt: new Date(now - 200_000).toISOString(),
    },
  ];
}

describe('In-app Notifications Bell & Inbox', () => {
  it('derives triggered and due reminders while excluding future un-triggered ones', () => {
    const now = Date.now();
    const reminders = createSampleReminders();
    const items = deriveNotificationItems(
      reminders,
      new Set(['rem-sent-1:' + reminders[0].lastTriggeredAt]),
      now,
    );

    expect(items).toHaveLength(2);
    expect(items.map(i => i.id)).toEqual(['rem-due-2', 'rem-sent-1']);
    expect(items[0].isDueNow).toBe(true);
    expect(items[0].isRead).toBe(false);
    expect(items[1].isDueNow).toBe(false);
    expect(items[1].isRead).toBe(true);
  });

  it('shows unread badge on Home, opens Notifications inbox, marks all read, and navigates on tap', async () => {
    const reminders = createSampleReminders();
    const task1: TaskDto = {
      id: 'task-1',
      title: 'Submit report',
      description: 'Q4 summary',
      status: 'pending',
      priority: 'high',
      category: 'Work',
      dueDate: new Date(Date.now() + 3_600_000).toISOString(),
      completedAt: null,
      version: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const sampleUser = {
      id: 'user-notif-1',
      name: 'Ananya Rao',
      email: 'ananya@example.com',
      phone: '+919876543210',
      status: 'active',
      isVerified: true,
      timezone: 'UTC',
    };

    const adapter: AxiosAdapter = async config => {
      const url = config.url ?? '';
      if (url.endsWith('/auth/refresh')) {
        return makeOk(config, {
          accessToken: 'acc-1',
          refreshToken: 'r1-'.padEnd(64, 'b'),
          refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          user: sampleUser,
        });
      }
      if (url.endsWith('/auth/me')) {
        return makeOk(config, { user: sampleUser });
      }
      if (url.endsWith('/tasks')) {
        return makeOk(config, {
          items: [task1],
          page: {
            nextCursor: null,
            hasMore: false,
            limit: 20,
            sort: 'createdAt_desc',
          },
          summary: {
            total: 1,
            byStatus: { pending: 1, in_progress: 0, completed: 0 },
            overdueCount: 0,
            overduePreview: [],
          },
        });
      }
      if (url.endsWith('/tasks/task-1')) {
        return makeOk(config, { task: task1 });
      }
      if (url.endsWith('/reminders')) {
        const statusParam = (config.params as { status?: string } | undefined)
          ?.status;
        const filtered = statusParam
          ? reminders.filter(r => r.status === statusParam)
          : reminders;
        return makeOk(config, {
          items: filtered,
          page: {
            nextCursor: null,
            hasMore: false,
            limit: 30,
            sort: 'scheduledAt_asc',
          },
        });
      }
      return makeOk(config, {});
    };

    const client = new ApiClient({
      httpAdapter: adapter,
    });
    const storage = new MockStorage();
    const queryClient = createAppQueryClient();
    const notifAdapter = new StubNotificationAdapter();

    const screen = await render(
      <AppProviders
        client={client}
        storage={storage}
        queryClient={queryClient}
        notificationAdapter={notifAdapter}
      >
        <AppNavigator />
      </AppProviders>,
    );

    const bellBtn = await screen.findByTestId('dashboard-notifications-btn');
    await waitFor(() => {
      expect(screen.getByTestId('notifications-bell-badge')).toHaveTextContent(
        '2',
      );
    });

    fireEvent.press(bellBtn);

    await screen.findByTestId('notifications-screen');
    expect(screen.getByTestId('notification-item-rem-sent-1')).toBeTruthy();
    expect(screen.getByTestId('notification-item-rem-due-2')).toBeTruthy();
    expect(screen.queryByTestId('notification-item-rem-future-3')).toBeNull();

    fireEvent.press(screen.getByTestId('notifications-mark-all-read-btn'));

    await waitFor(() => {
      expect(
        screen.queryByTestId('notifications-mark-all-read-btn'),
      ).toBeNull();
    });

    fireEvent.press(screen.getByTestId('notification-item-rem-sent-1'));
    await screen.findByTestId('task-detail-screen');
  });
});
