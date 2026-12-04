import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { AppNavigator } from '../../../app/AppNavigator';
import { AppProviders } from '../../../app/providers/AppProviders';
import { ApiClient } from '../../../infrastructure/api/apiClient';
import { createAppQueryClient } from '../../../infrastructure/query/queryClient';
import type {
  SecureSessionStorage,
  SecureStorageResult,
} from '../../../infrastructure/storage/secureSessionStorage';
import { resolveMobileEnvConfig } from '../../../shared/constants/env';
import type { StoredRefreshSession } from '../../auth/types/auth.types';
import type { TaskDto } from '../types/task.types';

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

function makeConfig(): InternalAxiosRequestConfig {
  return { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;
}

describe('Phase 3 Mobile Dashboard, Tasks List, Form Conflict & Session Isolation', () => {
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

  const userB = {
    id: 'user-b',
    name: 'User Beta',
    email: 'beta@example.com',
    isVerified: false,
    status: 'active' as const,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };

  const task1: TaskDto = {
    id: '674f00000000000000000101',
    title: 'Overdue Task One',
    description: 'First task',
    category: 'Work',
    priority: 'high',
    status: 'pending',
    dueDate: '2020-01-01T10:00:00.000Z',
    completedAt: null,
    version: 1,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  };

  const task2: TaskDto = {
    id: '674f00000000000000000102',
    title: 'Second Page Task',
    description: null,
    category: null,
    priority: 'medium',
    status: 'in_progress',
    dueDate: null,
    completedAt: null,
    version: 1,
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-01T09:00:00.000Z',
  };

  it('displays dashboard stats, paginates tasks, reuses create Idempotency-Key on retry, handles 409 draft preservation, completes and deletes', async () => {
    const storage = new MockStorage();
    const createKeysSeen: string[] = [];
    let failFirstCreate = true;
    let failFirstEditWith409 = true;
    let currentTask1: TaskDto = { ...task1 };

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
                items: [currentTask1],
                page: {
                  limit: 1,
                  hasMore: true,
                  nextCursor: 'cur-1',
                  sort: 'createdAt_desc',
                },
                summary: {
                  total: 2,
                  byStatus: { pending: 1, in_progress: 1, completed: 0 },
                  overdueCount: 1,
                  overduePreview: [currentTask1],
                },
              },
            },
          };
        }

        if (params.cursor === 'cur-1') {
          return {
            status: 200,
            statusText: 'OK',
            headers: {},
            config,
            data: {
              success: true,
              message: 'OK',
              data: {
                items: [task2],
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

        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'OK',
            data: {
              items: [currentTask1],
              page: {
                limit: 20,
                hasMore: true,
                nextCursor: 'cur-1',
                sort: 'createdAt_desc',
              },
            },
          },
        };
      }

      if (url.endsWith('/tasks') && method === 'POST') {
        const key = String(config.headers?.['Idempotency-Key'] ?? '');
        createKeysSeen.push(key);
        if (failFirstCreate) {
          failFirstCreate = false;
          throw new AxiosError('Network Error', 'ERR_NETWORK', config);
        }
        return {
          status: 201,
          statusText: 'Created',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Created',
            data: { task: currentTask1 },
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

      if (url.endsWith(`/tasks/${currentTask1.id}`) && method === 'GET') {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { success: true, message: 'OK', data: { task: currentTask1 } },
        };
      }

      if (url.endsWith(`/tasks/${currentTask1.id}`) && method === 'PATCH') {
        if (failFirstEditWith409) {
          failFirstEditWith409 = false;
          currentTask1 = { ...currentTask1, version: 2 };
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
                message: 'Task has changed; reload and try again',
                error: { code: 'VERSION_CONFLICT' },
                requestId: 'req-409-conflict',
              },
            },
          );
        }
        currentTask1 = {
          ...currentTask1,
          title: 'Updated Draft Title',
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
            data: { task: currentTask1 },
          },
        };
      }

      if (
        url.endsWith(`/tasks/${currentTask1.id}/complete`) &&
        method === 'PATCH'
      ) {
        currentTask1 = {
          ...currentTask1,
          status: 'completed',
          completedAt: '2026-12-03T13:00:00.000Z',
          version: 4,
        };
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Completed',
            data: { task: currentTask1 },
          },
        };
      }

      if (url.endsWith(`/tasks/${currentTask1.id}`) && method === 'DELETE') {
        expect(config.headers?.['If-Match']).toBe('"4"');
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
    const { getByTestId, getByText, getAllByText } = await render(
      <AppProviders client={client} storage={storage} queryClient={queryClient}>
        <AppNavigator />
      </AppProviders>,
    );

    // Dashboard renders counts & overdue preview
    await waitFor(() => {
      expect(getByTestId('stat-total')).toBeTruthy();
    });
    expect(getByText('2')).toBeTruthy();
    expect(getByTestId(`overdue-card-${task1.id}`)).toBeTruthy();

    // Navigate to TaskList and load page 2
    await fireEvent.press(getByTestId('overview-total-btn'));
    await waitFor(() => {
      expect(getByTestId('task-list-screen')).toBeTruthy();
      expect(getByTestId(`task-card-${task1.id}`)).toBeTruthy();
    });

    await fireEvent.press(getByTestId('task-list-load-more-btn'));
    await waitFor(() => {
      expect(getByTestId(`task-card-${task2.id}`)).toBeTruthy();
    });

    // Create task: missing date & time shows inline validation before any API call
    await fireEvent.press(getByTestId('task-list-create-btn'));
    await waitFor(() => {
      expect(getByTestId('task-form-screen')).toBeTruthy();
    });
    await fireEvent.changeText(
      getByTestId('task-title-input'),
      'New Idempotent Task',
    );
    await fireEvent.press(getByTestId('task-form-submit-btn'));
    await waitFor(() => {
      expect(getByTestId('task-duedate-input-error')).toBeTruthy();
      expect(getByTestId('task-duetime-input-error')).toBeTruthy();
    });
    expect(createKeysSeen).toHaveLength(0);

    // Pick date only -> still requires due time
    await fireEvent.press(getByTestId('task-duedate-input'));
    await fireEvent.press(getByTestId('task-duedate-input-today'));
    await fireEvent.press(getByTestId('task-form-submit-btn'));
    await waitFor(() => {
      expect(getByTestId('task-duetime-input-error')).toBeTruthy();
    });
    expect(createKeysSeen).toHaveLength(0);

    // Pick time -> first submit fails offline, retry reuses exact same Idempotency-Key
    await fireEvent.press(getByTestId('task-duetime-input'));
    await fireEvent.press(getByTestId('task-duetime-input-hour-5'));
    await fireEvent.press(getByTestId('task-duetime-input-period-pm'));
    await fireEvent.press(getByTestId('task-duetime-input-minute-30'));
    await fireEvent.press(getByTestId('task-duetime-input-confirm'));
    await fireEvent.press(getByTestId('task-form-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('task-form-error')).toBeTruthy();
    });
    // Retry create
    await fireEvent.press(getByTestId('task-form-submit-btn'));
    await waitFor(() => {
      expect(getByTestId('task-detail-screen')).toBeTruthy();
    });
    expect(createKeysSeen).toHaveLength(2);
    expect(createKeysSeen[0]).toBe(createKeysSeen[1]);

    // Edit -> 409 preserves draft, reloads latest v2, saves v3
    await fireEvent.press(getByTestId('detail-edit-btn'));
    await waitFor(() => {
      expect(getByTestId('task-form-screen')).toBeTruthy();
    });
    await fireEvent.changeText(
      getByTestId('task-title-input'),
      'Updated Draft Title',
    );
    await fireEvent.press(getByTestId('task-form-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('task-form-error')).toBeTruthy();
    });
    expect(getByText(/Your draft has been preserved/)).toBeTruthy();
    await fireEvent.press(getByTestId('task-form-error-retry'));
    await waitFor(() => {
      expect(getByText('Save Changes (v2)')).toBeTruthy();
    });
    await fireEvent.changeText(
      getByTestId('task-title-input'),
      'Updated Draft Title',
    );
    await fireEvent.press(getByTestId('task-form-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('task-detail-screen')).toBeTruthy();
    });

    // Complete -> v4, then Delete confirmation dialog -> If-Match "4"
    await fireEvent.press(getByTestId('detail-complete-btn'));
    await waitFor(() => {
      expect(getByTestId('detail-status')).toBeTruthy();
      expect(getAllByText('Completed').length).toBeGreaterThanOrEqual(2);
    });

    await fireEvent.press(getByTestId('detail-delete-btn'));
    await waitFor(() => {
      expect(getByTestId('delete-confirm-dialog')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('confirm-delete-btn'));
    await waitFor(() => {
      expect(getByTestId('task-list-screen')).toBeTruthy();
    });
  });

  it('prevents late task responses from User A from populating User B after logout and account switch', async () => {
    const storage = new MockStorage();
    let activeJwt = 'jwt-user-a';
    let resolveLateUserATasks!: (val: AxiosResponse<unknown>) => void;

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
              accessToken: activeJwt,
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
          data: {
            success: true,
            message: 'OK',
            data: { user: activeJwt === 'jwt-user-a' ? userA : userB },
          },
        };
      }
      if (url.endsWith('/auth/login')) {
        activeJwt = 'jwt-user-b';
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
              accessToken: 'jwt-user-b',
              refreshToken: 'rb-'.padEnd(64, 'c'),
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
      if (url.includes('/tasks')) {
        const authHeader = String(config.headers?.Authorization ?? '');
        if (authHeader.includes('jwt-user-a')) {
          return new Promise<AxiosResponse<unknown>>(resolve => {
            resolveLateUserATasks = resolve;
          });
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
              items: [],
              page: {
                limit: 1,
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
    const { getByTestId, queryByText } = await render(
      <AppProviders client={client} storage={storage} queryClient={queryClient}>
        <AppNavigator />
      </AppProviders>,
    );

    // User A is on Dashboard while User A's summary fetch is pending
    await waitFor(() => {
      expect(getByTestId('dashboard-screen')).toBeTruthy();
      expect(typeof resolveLateUserATasks).toBe('function');
    });

    // User A signs out via Profile tab BEFORE late summary resolves
    await fireEvent.press(getByTestId('tab-profile'));
    await waitFor(() => {
      expect(getByTestId('profile-signout-btn')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('profile-signout-btn'));
    await waitFor(() => {
      expect(getByTestId('signin-screen')).toBeTruthy();
    });

    // User B signs in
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
      expect(getByTestId('dashboard-screen')).toBeTruthy();
      expect(getByTestId('dashboard-today-heading')).toBeTruthy();
      expect(getByTestId('stat-total')).toBeTruthy();
    });

    // Now User A's late HTTP response arrives with User A's private overdue task
    await act(async () => {
      resolveLateUserATasks({
        status: 200,
        statusText: 'OK',
        headers: {},
        config: makeConfig(),
        data: {
          success: true,
          message: 'OK',
          data: {
            items: [task1],
            page: {
              limit: 1,
              hasMore: false,
              nextCursor: null,
              sort: 'createdAt_desc',
            },
            summary: {
              total: 99,
              byStatus: { pending: 99, in_progress: 0, completed: 0 },
              overdueCount: 99,
              overduePreview: [task1],
            },
          },
        },
      });
    });

    // User B's UI must remain strictly User B's (0 tasks, never User A's Overdue Task One)
    expect(queryByText('Overdue Task One')).toBeNull();
    expect(getByTestId('stat-total').props.children).toBe(0);
  });

  it('allows opening and editing an existing task that has no due date on unrelated fields', async () => {
    const storage = new MockStorage();
    let legacyTask: TaskDto = {
      ...task2,
      status: 'pending',
      dueDate: null,
      version: 1,
    };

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
              accessToken: 'jwt-legacy',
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
      if (url.endsWith('/reminders')) {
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
              items: [legacyTask],
              page: {
                limit: 20,
                hasMore: false,
                nextCursor: null,
                sort: 'createdAt_desc',
              },
              summary: {
                total: 1,
                byStatus: { pending: 0, in_progress: 1, completed: 0 },
                overdueCount: 0,
                overduePreview: [],
              },
            },
          },
        };
      }
      if (url.endsWith(`/tasks/${legacyTask.id}`) && method === 'GET') {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: { success: true, message: 'OK', data: { task: legacyTask } },
        };
      }
      if (url.endsWith(`/tasks/${legacyTask.id}`) && method === 'PATCH') {
        const body = JSON.parse(String(config.data ?? '{}')) as {
          title?: string;
          status?: TaskDto['status'];
        };
        legacyTask = {
          ...legacyTask,
          title: body.title ?? legacyTask.title,
          status: body.status ?? legacyTask.status,
          version: legacyTask.version + 1,
        };
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Updated',
            data: { task: legacyTask },
          },
        };
      }
      throw new Error(`Unexpected ${method} ${url}`);
    };

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const queryClient = createAppQueryClient();
    const { getByTestId, getByText } = await render(
      <AppProviders client={client} storage={storage} queryClient={queryClient}>
        <AppNavigator />
      </AppProviders>,
    );

    await fireEvent.press(getByTestId('tab-tasks'));
    await waitFor(() => {
      expect(getByTestId(`task-card-${legacyTask.id}`)).toBeTruthy();
    });
    await fireEvent.press(getByTestId(`task-card-${legacyTask.id}`));
    await waitFor(() => {
      expect(getByTestId('detail-in-progress-btn')).toBeTruthy();
      expect(getByTestId('detail-edit-btn')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('detail-in-progress-btn'));
    await waitFor(() => {
      expect(getByText('In Progress')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('detail-edit-btn'));
    await waitFor(() => {
      expect(getByTestId('task-form-screen')).toBeTruthy();
    });

    await fireEvent.changeText(
      getByTestId('task-title-input'),
      'Legacy Task Renamed',
    );
    await fireEvent.press(getByTestId('task-form-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('task-detail-screen')).toBeTruthy();
      expect(getByText('Legacy Task Renamed')).toBeTruthy();
    });
  });
});
