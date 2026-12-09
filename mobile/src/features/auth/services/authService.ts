import {
  apiClient,
  type ApiClient,
} from '../../../infrastructure/api/apiClient';
import type { ApiClientResult } from '../../../shared/types/api';
import type {
  ActiveSessionsPage,
  AuthTokenBundle,
  RefreshTokenBundle,
  SafeUser,
} from '../types/auth.types';

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  phone: string;
}

export interface LoginInput {
  email: string;
  password: string;
  deviceId?: string;
}

export interface ResetPasswordInput {
  token: string;
  newPassword: string;
}

export function createAuthService(client: ApiClient = apiClient) {
  return {
    register(
      input: RegisterInput,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<{ user: SafeUser }>> {
      return client.requestV1<{ user: SafeUser }, RegisterInput>(
        '/auth/register',
        {
          method: 'POST',
          data: input,
          signal,
          skipAuth: true,
          retryOnUnauthorized: false,
        },
      );
    },

    login(
      input: LoginInput,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<AuthTokenBundle>> {
      return client.requestV1<AuthTokenBundle, LoginInput>('/auth/login', {
        method: 'POST',
        data: input,
        signal,
        skipAuth: true,
        retryOnUnauthorized: false,
      });
    },

    refresh(
      refreshToken: string,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<RefreshTokenBundle>> {
      return client.requestV1<RefreshTokenBundle, { refreshToken: string }>(
        '/auth/refresh',
        {
          method: 'POST',
          data: { refreshToken },
          signal,
          skipAuth: true,
          retryOnUnauthorized: false,
        },
      );
    },

    logout(refreshToken: string): Promise<ApiClientResult<void>> {
      return client.requestV1<void, { refreshToken: string }>('/auth/logout', {
        method: 'POST',
        data: { refreshToken },
        skipAuth: true,
        retryOnUnauthorized: false,
      });
    },

    getMe(
      signal?: AbortSignal,
      accessTokenOverride?: string,
    ): Promise<ApiClientResult<{ user: SafeUser }>> {
      return client.requestV1<{ user: SafeUser }>('/auth/me', {
        method: 'GET',
        signal,
        ...(accessTokenOverride !== undefined
          ? {
              headers: { Authorization: `Bearer ${accessTokenOverride}` },
              retryOnUnauthorized: false,
            }
          : {}),
      });
    },

    forgotPassword(
      email: string,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<undefined>> {
      return client.requestV1<undefined, { email: string }>(
        '/auth/forgot-password',
        {
          method: 'POST',
          data: { email },
          signal,
          skipAuth: true,
          retryOnUnauthorized: false,
        },
      );
    },

    resetPassword(
      input: ResetPasswordInput,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<undefined>> {
      return client.requestV1<undefined, ResetPasswordInput>(
        '/auth/reset-password',
        {
          method: 'POST',
          data: input,
          signal,
          skipAuth: true,
          retryOnUnauthorized: false,
        },
      );
    },

    listSessions(
      params: { page?: number; limit?: number } = {},
      signal?: AbortSignal,
    ): Promise<ApiClientResult<ActiveSessionsPage>> {
      return client.requestV1<ActiveSessionsPage>('/auth/sessions', {
        method: 'GET',
        params,
        signal,
      });
    },
  };
}

export const authService = createAuthService();
