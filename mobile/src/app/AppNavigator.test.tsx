import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  AxiosError,
  AxiosHeaders,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { AppNavigator } from './AppNavigator';
import { AppProviders } from './providers/AppProviders';
import type { StoredRefreshSession } from '../features/auth/types/auth.types';
import { ApiClient } from '../infrastructure/api/apiClient';
import type {
  SecureSessionStorage,
  SecureStorageResult,
} from '../infrastructure/storage/secureSessionStorage';
import { resolveMobileEnvConfig } from '../shared/constants/env';

class MockSecureStorage implements SecureSessionStorage {
  public session: StoredRefreshSession | null = null;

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

describe('Auth Navigation, Registration Validation, Safe Errors & 4-Tab Shell', () => {
  const testEnv = resolveMobileEnvConfig({
    appEnv: 'development',
    isDev: true,
    apiBaseUrl: 'http://localhost:5000',
  });

  const sampleUser = {
    id: 'user-1',
    name: 'Priya Sharma',
    email: 'priya@example.com',
    phone: '+919876543210',
    isVerified: false,
    status: 'active' as const,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  };

  it('validates login inputs, requires phone & 8+ char password on register, normalizes E.164 phone, navigates 4 tabs, and clears protected routes on sign out', async () => {
    const storage = new MockSecureStorage();
    let capturedRegisterBody: Record<string, unknown> | null = null;

    const adapter: AxiosAdapter = async config => {
      if (config.url?.endsWith('/auth/register')) {
        capturedRegisterBody = JSON.parse(
          String(config.data ?? '{}'),
        ) as Record<string, unknown>;
        return {
          status: 201,
          statusText: 'Created',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Account created successfully',
            data: { user: sampleUser },
          },
        };
      }
      if (config.url?.endsWith('/auth/login')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Signed in successfully',
            data: {
              user: sampleUser,
              accessToken: 'access-jwt-token',
              refreshToken: 'r0-'.padEnd(64, 'a'),
              tokenType: 'Bearer',
              expiresInSeconds: 900,
              refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            },
          },
        };
      }
      if (config.url?.includes('/api/v1/tasks')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Tasks fetched successfully',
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
      if (config.url?.includes('/api/v1/reminders')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Reminders fetched successfully',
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
      if (config.url?.endsWith('/auth/logout')) {
        return {
          status: 204,
          statusText: 'No Content',
          headers: {},
          config,
          data: '',
        };
      }
      throw new Error(`Unexpected URL: ${config.url}`);
    };

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const { getByTestId, queryByTestId } = await render(
      <AppProviders client={client} storage={storage}>
        <AppNavigator enableHealthProbe />
      </AppProviders>,
    );

    // No stored token -> lands on SignInScreen without Dev Connectivity Check button
    await waitFor(() => {
      expect(getByTestId('signin-screen')).toBeTruthy();
    });
    expect(queryByTestId('signin-goto-devhealth-btn')).toBeNull();

    // Invalid form input is blocked with field error
    await fireEvent.press(getByTestId('signin-submit-btn'));
    await waitFor(() => {
      expect(getByTestId('signin-email-input-error')).toBeTruthy();
    });

    // Navigate to Register -> verify required phone + confirmation + 15+ char password
    await fireEvent.press(getByTestId('signin-goto-register-btn'));
    await waitFor(() => {
      expect(getByTestId('register-screen')).toBeTruthy();
    });

    await fireEvent.changeText(
      getByTestId('register-name-input'),
      'Priya Sharma',
    );
    await fireEvent.changeText(
      getByTestId('register-email-input'),
      'priya@example.com',
    );
    // Missing phone + weak password + mismatch
    await fireEvent.changeText(getByTestId('register-password-input'), 'short');
    await fireEvent.changeText(
      getByTestId('register-confirm-password-input'),
      'mismatch',
    );
    await fireEvent.press(getByTestId('register-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('register-phone-input-error')).toBeTruthy();
      expect(getByTestId('register-password-input-error')).toBeTruthy();
      expect(getByTestId('register-confirm-password-input-error')).toBeTruthy();
    });

    // Enter valid Indian national number (default +91) and 8-char password
    await fireEvent.changeText(
      getByTestId('register-phone-input'),
      '98765 43210',
    );
    await fireEvent.changeText(
      getByTestId('register-password-input'),
      'oakriver',
    );
    await fireEvent.changeText(
      getByTestId('register-confirm-password-input'),
      'oakriver',
    );
    await fireEvent.press(getByTestId('register-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('signin-screen')).toBeTruthy();
      expect(getByTestId('signin-notice')).toBeTruthy();
    });
    expect(capturedRegisterBody).toEqual({
      name: 'Priya Sharma',
      email: 'priya@example.com',
      password: 'oakriver',
      phone: '+919876543210',
    });

    // Sign in -> lands on protected 4-tab Home screen
    await fireEvent.changeText(
      getByTestId('signin-password-input'),
      'oakriver',
    );
    await fireEvent.press(getByTestId('signin-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('dashboard-screen')).toBeTruthy();
      expect(getByTestId('tab-home')).toBeTruthy();
      expect(getByTestId('tab-tasks')).toBeTruthy();
      expect(getByTestId('tab-reminders')).toBeTruthy();
      expect(getByTestId('tab-profile')).toBeTruthy();
    });
    expect(storage.session?.refreshToken).toBe('r0-'.padEnd(64, 'a'));

    // Navigate to Profile tab and Sign Out -> clears storage & unmounts protected routes
    await fireEvent.press(getByTestId('tab-profile'));
    await waitFor(() => {
      expect(getByTestId('profile-settings-screen')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('profile-signout-btn'));
    await waitFor(() => {
      expect(getByTestId('signin-screen')).toBeTruthy();
    });
    expect(queryByTestId('dashboard-screen')).toBeNull();
    expect(storage.session).toBeNull();
  });

  it('hides Reference IDs on auth errors, shows safe duplicate-registration routing, and supports international phone selection', async () => {
    const storage = new MockSecureStorage();
    let capturedPhone = '';

    const adapter: AxiosAdapter = async config => {
      if (config.url?.endsWith('/auth/login')) {
        throw new AxiosError(
          'Unauthorized',
          'ERR_BAD_REQUEST',
          config,
          undefined,
          {
            status: 401,
            statusText: 'Unauthorized',
            headers: {},
            config: makeConfig(),
            data: {
              success: false,
              message: 'Invalid email or password',
              error: { code: 'INVALID_CREDENTIALS' },
              requestId: 'req-secret-trace-999',
            },
          },
        );
      }
      if (config.url?.endsWith('/auth/register')) {
        const parsed = JSON.parse(String(config.data ?? '{}')) as {
          phone: string;
        };
        capturedPhone = parsed.phone;
        throw new AxiosError('Conflict', 'ERR_BAD_REQUEST', config, undefined, {
          status: 409,
          statusText: 'Conflict',
          headers: {},
          config: makeConfig(),
          data: {
            success: false,
            message: 'An account with this email already exists',
            error: { code: 'EMAIL_ALREADY_EXISTS' },
            requestId: 'req-dup-trace-888',
          },
        });
      }
      throw new Error(`Unexpected URL: ${config.url}`);
    };

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const { getByTestId, queryByText, getByText } = await render(
      <AppProviders client={client} storage={storage}>
        <AppNavigator />
      </AppProviders>,
    );

    await waitFor(() => {
      expect(getByTestId('signin-screen')).toBeTruthy();
    });

    await fireEvent.changeText(
      getByTestId('signin-email-input'),
      'alex@example.com',
    );
    await fireEvent.changeText(
      getByTestId('signin-password-input'),
      'WrongPass123',
    );
    await fireEvent.press(getByTestId('signin-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('signin-error')).toBeTruthy();
    });
    expect(getByText('Invalid email or password.')).toBeTruthy();
    expect(queryByText(/Reference ID/i)).toBeNull();
    expect(queryByText(/req-secret-trace-999/)).toBeNull();

    // Go to Register, switch country to US (+1), submit duplicate email -> non-enumerating guidance + Sign In / Forgot Password actions
    await fireEvent.press(getByTestId('signin-goto-register-btn'));
    await waitFor(() => {
      expect(getByTestId('register-screen')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('register-country-btn'));
    await waitFor(() => {
      expect(getByTestId('country-option-US')).toBeTruthy();
    });
    await fireEvent.press(getByTestId('country-option-US'));

    await fireEvent.changeText(
      getByTestId('register-name-input'),
      'Alex Rivera',
    );
    await fireEvent.changeText(
      getByTestId('register-email-input'),
      'alex@example.com',
    );
    await fireEvent.changeText(
      getByTestId('register-phone-input'),
      '415 555 2671',
    );
    await fireEvent.changeText(
      getByTestId('register-password-input'),
      'maple river lantern 2026',
    );
    await fireEvent.changeText(
      getByTestId('register-confirm-password-input'),
      'maple river lantern 2026',
    );
    await fireEvent.press(getByTestId('register-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('register-error')).toBeTruthy();
    });
    expect(capturedPhone).toBe('+14155552671');
    expect(queryByText(/already exists/i)).toBeNull();
    expect(queryByText(/Reference ID/i)).toBeNull();
    expect(getByTestId('register-error-retry')).toBeTruthy();
    expect(getByTestId('register-error-secondary')).toBeTruthy();
  });

  it('supports forgot-password and reset-password with 8+ char validation returning to SignIn', async () => {
    const storage = new MockSecureStorage();
    const adapter: AxiosAdapter = async config => {
      if (config.url?.endsWith('/auth/forgot-password')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message:
              'If an eligible account exists for that email, recovery instructions have been sent.',
          },
        };
      }
      if (config.url?.endsWith('/auth/reset-password')) {
        return {
          status: 200,
          statusText: 'OK',
          headers: {},
          config,
          data: {
            success: true,
            message: 'Password has been reset. Please sign in again.',
          },
        };
      }
      throw new AxiosError('Unexpected', 'ERR_BAD_REQUEST', config, undefined, {
        status: 404,
        statusText: 'Not Found',
        headers: {},
        config: makeConfig(),
        data: {},
      });
    };

    const client = new ApiClient({ env: testEnv, httpAdapter: adapter });
    const { getByTestId } = await render(
      <AppProviders client={client} storage={storage}>
        <AppNavigator />
      </AppProviders>,
    );

    await waitFor(() => {
      expect(getByTestId('signin-screen')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('signin-goto-forgot-btn'));
    await waitFor(() => {
      expect(getByTestId('forgot-password-screen')).toBeTruthy();
    });

    await fireEvent.changeText(
      getByTestId('forgot-email-input'),
      'priya@example.com',
    );
    await fireEvent.press(getByTestId('forgot-submit-btn'));
    await waitFor(() => {
      expect(getByTestId('forgot-success')).toBeTruthy();
    });

    await fireEvent.press(getByTestId('forgot-goto-reset-btn'));
    await waitFor(() => {
      expect(getByTestId('reset-password-screen')).toBeTruthy();
    });

    await fireEvent.changeText(
      getByTestId('reset-token-input'),
      't'.repeat(48),
    );
    await fireEvent.changeText(getByTestId('reset-password-input'), 'pinecone');
    await fireEvent.changeText(
      getByTestId('reset-confirm-password-input'),
      'pinecone',
    );
    await fireEvent.press(getByTestId('reset-submit-btn'));

    await waitFor(() => {
      expect(getByTestId('signin-screen')).toBeTruthy();
      expect(getByTestId('signin-notice')).toBeTruthy();
    });
  });
});
