import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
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
import { QueryClient } from '@tanstack/react-query';
import type {
  SecureSessionStorage,
  SecureStorageResult,
} from '../../../infrastructure/storage/secureSessionStorage';
import { resolveMobileEnvConfig } from '../../../shared/constants/env';
import type {
  SafeSessionDto,
  StoredRefreshSession,
} from '../../auth/types/auth.types';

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

class MockNotificationAdapter implements NotificationAdapter {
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
    return { ...DEFAULT_NOTIFICATION_PREFERENCES };
  }
  async setPreferences(_next: NotificationPreferences): Promise<void> {}
}

const testEnv = resolveMobileEnvConfig({
  appEnv: 'development',
  apiBaseUrl: 'http://localhost:5000',
  isDev: true,
});

function makeConfig(): InternalAxiosRequestConfig {
  return { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
}

describe('Profile & Settings -> Signed-in devices flow', () => {
  it('navigates from Profile & Settings, handles error/retry, displays sessions with This device badge, and clears cache on sign-out / account switch', async () => {
    let activeUser: 'userA' | 'userB' = 'userA';
    let failFirstSessionsCall = true;
    const sessionsByUser: Record<'userA' | 'userB', SafeSessionDto[]> = {
      userA: [
        {
          id: 'sess-a1',
          deviceLabel: 'Android device',
          lastUsedAt: '2026-12-09T04:45:00.000Z',
          isCurrent: true,
        },
        {
          id: 'sess-a2',
          deviceLabel: 'Unknown device',
          lastUsedAt: '2026-12-08T10:15:00.000Z',
          isCurrent: false,
        },
      ],
      userB: [],
    };

    const adapter: AxiosAdapter = async config => {
      const url = config.url ?? '';
      if (url.endsWith('/auth/refresh')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'Refreshed',
            data: {
              accessToken: `access-${activeUser}`,
              refreshToken: `refresh-${activeUser}-new-token-0123456789abcdef`,
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: '2027-01-01T00:00:00.000Z',
            },
          },
        };
      }
      if (url.endsWith('/auth/login')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'Signed in',
            data: {
              user: {
                id: 'user-b',
                name: 'User B',
                email: 'userb@example.com',
                isVerified: true,
                status: 'active',
                createdAt: '2026-12-01T00:00:00.000Z',
                updatedAt: '2026-12-01T00:00:00.000Z',
              },
              accessToken: 'access-userB',
              refreshToken: 'refresh-userB-token-0123456789abcdef012345',
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: '2027-01-01T00:00:00.000Z',
            },
          },
        };
      }
      if (url.endsWith('/auth/me')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'OK',
            data: {
              user: {
                id: activeUser === 'userA' ? 'user-a' : 'user-b',
                name: activeUser === 'userA' ? 'User A' : 'User B',
                email:
                  activeUser === 'userA'
                    ? 'usera@example.com'
                    : 'userb@example.com',
                isVerified: true,
                status: 'active',
                createdAt: '2026-12-01T00:00:00.000Z',
                updatedAt: '2026-12-01T00:00:00.000Z',
              },
            },
          },
        };
      }
      if (url.endsWith('/auth/sessions')) {
        if (failFirstSessionsCall) {
          failFirstSessionsCall = false;
          return {
            status: 500,
            statusText: 'Internal Server Error',
            headers: {},
            config: makeConfig(),
            data: {
              success: false,
              message: 'Server error',
              error: { code: 'INTERNAL_ERROR' },
              requestId: 'req-sess-err',
            },
          };
        }
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'Active sessions fetched successfully',
            data: {
              items: sessionsByUser[activeUser],
              page: {
                page: 1,
                limit: 20,
                total: sessionsByUser[activeUser].length,
                hasMore: false,
              },
            },
          },
        };
      }
      if (url.endsWith('/auth/logout')) {
        return {
          status: 204,
          statusText: 'No Content',
          headers: {},
          config: makeConfig(),
          data: undefined,
        };
      }
      if (url.endsWith('/tasks/summary')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'OK',
            data: {
              total: 0,
              byStatus: { pending: 0, in_progress: 0, completed: 0 },
              overdueCount: 0,
              overduePreview: [],
            },
          },
        };
      }
      if (url.includes('/tasks') || url.includes('/reminders')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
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
            },
          },
        };
      }
      throw new Error(`Unhandled URL: ${url}`);
    };

    const storage = new MockStorage({
      refreshToken: 'refresh-userA-initial-token-0123456789abcdef',
      refreshExpiresAt: '2027-01-01T00:00:00.000Z',
    });
    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
    const notifAdapter = new MockNotificationAdapter();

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

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-screen')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-profile'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('profile-signed-in-devices-btn')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('profile-signed-in-devices-btn'));
    });

    // First call fails -> ErrorState + Retry
    await waitFor(() => {
      expect(screen.getByTestId('signed-in-devices-error')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('signed-in-devices-error-retry'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('session-card-sess-a1')).toBeTruthy();
    });

    expect(screen.getByTestId('session-label-sess-a1').props.children).toBe(
      'Android device',
    );
    expect(screen.getByTestId('session-current-sess-a1')).toBeTruthy();
    expect(screen.getByTestId('session-label-sess-a2').props.children).toBe(
      'Unknown device',
    );
    expect(screen.queryByTestId('session-current-sess-a2')).toBeNull();
    expect(
      screen.getByTestId('session-activity-sess-a1').props.children.join(''),
    ).toContain('Last token refresh:');
  });

  it('clears cached session data on sign-out and account switch', async () => {
    let activeUser: 'userA' | 'userB' = 'userA';
    const sessionsByUser: Record<'userA' | 'userB', SafeSessionDto[]> = {
      userA: [
        {
          id: 'sess-a1',
          deviceLabel: 'Android device',
          lastUsedAt: '2026-12-09T04:45:00.000Z',
          isCurrent: true,
        },
      ],
      userB: [],
    };

    const adapter: AxiosAdapter = async config => {
      const url = config.url ?? '';
      if (url.endsWith('/auth/refresh')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'Refreshed',
            data: {
              accessToken: `access-${activeUser}`,
              refreshToken: `refresh-${activeUser}-new-token-0123456789abcdef`,
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: '2027-01-01T00:00:00.000Z',
            },
          },
        };
      }
      if (url.endsWith('/auth/login')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'Signed in',
            data: {
              user: {
                id: 'user-b',
                name: 'User B',
                email: 'userb@example.com',
                isVerified: true,
                status: 'active',
                createdAt: '2026-12-01T00:00:00.000Z',
                updatedAt: '2026-12-01T00:00:00.000Z',
              },
              accessToken: 'access-userB',
              refreshToken: 'refresh-userB-token-0123456789abcdef012345',
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: '2027-01-01T00:00:00.000Z',
            },
          },
        };
      }
      if (url.endsWith('/auth/me')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'OK',
            data: {
              user: {
                id: activeUser === 'userA' ? 'user-a' : 'user-b',
                name: activeUser === 'userA' ? 'User A' : 'User B',
                email:
                  activeUser === 'userA'
                    ? 'usera@example.com'
                    : 'userb@example.com',
                isVerified: true,
                status: 'active',
                createdAt: '2026-12-01T00:00:00.000Z',
                updatedAt: '2026-12-01T00:00:00.000Z',
              },
            },
          },
        };
      }
      if (url.endsWith('/auth/sessions')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'Active sessions fetched successfully',
            data: {
              items: sessionsByUser[activeUser],
              page: {
                page: 1,
                limit: 20,
                total: sessionsByUser[activeUser].length,
                hasMore: false,
              },
            },
          },
        };
      }
      if (url.endsWith('/auth/logout')) {
        return {
          status: 204,
          statusText: 'No Content',
          headers: {},
          config: makeConfig(),
          data: undefined,
        };
      }
      if (url.endsWith('/tasks/summary')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'OK',
            data: {
              total: 0,
              byStatus: { pending: 0, in_progress: 0, completed: 0 },
              overdueCount: 0,
              overduePreview: [],
            },
          },
        };
      }
      return {
        status: 200,
        statusText: 'OK',
        headers: {},
        config: makeConfig(),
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
          },
        },
      };
    };

    const storage = new MockStorage({
      refreshToken: 'refresh-userA-initial-token-0123456789abcdef',
      refreshExpiresAt: '2027-01-01T00:00:00.000Z',
    });
    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const notifAdapter = new MockNotificationAdapter();

    // Seed User A sessions in cache via User A's session
    await queryClient.prefetchQuery({
      queryKey: ['auth', 'sessions', 'user-a', 1, 20],
      queryFn: async () => ({
        items: sessionsByUser.userA,
        page: { page: 1, limit: 20, total: 1, hasMore: false },
      }),
    });
    expect(
      queryClient.getQueryData(['auth', 'sessions', 'user-a', 1, 20]),
    ).toBeDefined();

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

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-screen')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-profile'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('profile-signout-btn')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('profile-signout-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('signin-screen')).toBeTruthy();
    });
    expect(
      queryClient.getQueryData(['auth', 'sessions', 'user-a', 1, 20]),
    ).toBeUndefined();

    activeUser = 'userB';
    await act(async () => {
      fireEvent.changeText(
        screen.getByTestId('signin-email-input'),
        'userb@example.com',
      );
      fireEvent.changeText(
        screen.getByTestId('signin-password-input'),
        'UserBPassword#2026',
      );
      fireEvent.press(screen.getByTestId('signin-submit-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-screen')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-profile'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('profile-signed-in-devices-btn')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('profile-signed-in-devices-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('signed-in-devices-empty')).toBeTruthy();
    });
    expect(screen.queryByTestId('session-card-sess-a1')).toBeNull();
  });

  it('loads subsequent pages when hasMore is true, deduplicates rows, and retries failed next-page requests', async () => {
    const page1Items: SafeSessionDto[] = Array.from({ length: 20 }, (_, i) => ({
      id: `sess-${i + 1}`,
      deviceLabel: i === 0 ? 'Android device' : `Web browser`,
      lastUsedAt: new Date(Date.UTC(2026, 11, 10, 12, 0 - i)).toISOString(),
      isCurrent: i === 0,
    }));
    const page2Items: SafeSessionDto[] = [
      page1Items[19], // overlap to verify deduplication
      {
        id: 'sess-21',
        deviceLabel: 'Unknown device',
        lastUsedAt: '2026-12-09T09:00:00.000Z',
        isCurrent: false,
      },
      {
        id: 'sess-22',
        deviceLabel: 'Web browser',
        lastUsedAt: '2026-12-09T08:00:00.000Z',
        isCurrent: false,
      },
    ];

    let failPage2Once = true;

    const adapter: AxiosAdapter = async config => {
      const url = config.url ?? '';
      if (url.endsWith('/auth/refresh')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'Refreshed',
            data: {
              accessToken: 'access-paginated',
              refreshToken: 'refresh-paginated-next-token-0123456789abcdef',
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: '2027-01-01T00:00:00.000Z',
            },
          },
        };
      }
      if (url.endsWith('/auth/me')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'OK',
            data: {
              user: {
                id: 'user-p',
                name: 'Paginated User',
                email: 'paginated@example.com',
                timezone: 'UTC',
                role: 'user',
                accountStatus: 'active',
                createdAt: '2026-12-01T00:00:00.000Z',
              },
            },
          },
        };
      }
      if (url.includes('/tasks') || url.includes('/reminders')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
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
            },
          },
        };
      }
      if (url.endsWith('/auth/sessions')) {
        const requestedPage = Number(
          (config.params as { page?: number } | undefined)?.page ?? 1,
        );
        if (requestedPage === 2) {
          if (failPage2Once) {
            failPage2Once = false;
            return {
              status: 503,
              statusText: 'Service Unavailable',
              headers: {},
              config: makeConfig(),
              data: {
                success: false,
                error: {
                  code: 'SERVICE_UNAVAILABLE',
                  message: 'Temporary outage',
                },
                requestId: 'req-page2-fail',
              },
            };
          }
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            config: makeConfig(),
            data: {
              success: true,
              message: 'OK',
              data: {
                items: page2Items,
                page: { page: 2, limit: 20, total: 22, hasMore: false },
              },
            },
          };
        }
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config: makeConfig(),
          data: {
            success: true,
            message: 'OK',
            data: {
              items: page1Items,
              page: { page: 1, limit: 20, total: 22, hasMore: true },
            },
          },
        };
      }
      throw new Error(`Unhandled request: ${config.method} ${url}`);
    };

    const storage = new MockStorage({
      refreshToken: 'refresh-paginated-init-token-0123456789abcdef',
      refreshExpiresAt: '2027-01-01T00:00:00.000Z',
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const notifAdapter = new MockNotificationAdapter();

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

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-screen')).toBeTruthy();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('tab-profile'));
    });
    await waitFor(() => {
      expect(screen.getByTestId('profile-signed-in-devices-btn')).toBeTruthy();
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('profile-signed-in-devices-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('session-card-sess-1')).toBeTruthy();
      expect(screen.getByTestId('session-card-sess-20')).toBeTruthy();
      expect(
        screen.getByTestId('signed-in-devices-load-more-btn'),
      ).toBeTruthy();
    });

    // First next-page attempt fails -> inline error shown, page 1 stays visible
    await act(async () => {
      fireEvent.press(screen.getByTestId('signed-in-devices-load-more-btn'));
    });

    await waitFor(() => {
      expect(
        screen.getByTestId('signed-in-devices-load-more-error'),
      ).toBeTruthy();
      expect(screen.getByTestId('session-card-sess-1')).toBeTruthy();
    });

    // Retry next page -> appends sess-21 & sess-22, deduplicates sess-20, hides Load more
    await act(async () => {
      fireEvent.press(screen.getByTestId('signed-in-devices-load-more-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('session-card-sess-21')).toBeTruthy();
      expect(screen.getByTestId('session-card-sess-22')).toBeTruthy();
      expect(
        screen.queryByTestId('signed-in-devices-load-more-btn'),
      ).toBeNull();
    });
    expect(screen.getAllByTestId('session-card-sess-20')).toHaveLength(1);
  });
});
