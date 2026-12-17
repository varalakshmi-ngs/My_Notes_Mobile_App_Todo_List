import {
  apiClient,
  type ApiClient,
} from '../../../infrastructure/api/apiClient';
import { deviceIdentityService } from '../../../services/security/deviceIdentityService';
import type { ApiClientResult } from '../../../shared/types/api';
import type {
  ActiveSessionsPage,
  AuthTokenBundle,
  LoginHistoryPage,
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
  installationId?: string;
  deviceName?: string;
  deviceModel?: string;
  platform?: 'android' | 'ios' | 'unknown';
  osVersion?: string;
  appVersion?: string;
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

    async login(
      input: LoginInput,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<AuthTokenBundle>> {
      let metadata: Partial<LoginInput> = {};
      if (input.installationId === undefined) {
        try {
          const device = await deviceIdentityService.getDeviceMetadata();
          metadata = {
            deviceId: device.deviceId,
            installationId: device.installationId,
            deviceName: device.deviceName,
            deviceModel: device.deviceModel,
            platform: device.platform,
            osVersion: device.osVersion,
            appVersion: device.appVersion,
          };
        } catch {
          // Proceed without optional metadata if native DeviceInfo fails
        }
      }
      return client.requestV1<AuthTokenBundle, LoginInput>('/auth/login', {
        method: 'POST',
        data: { ...metadata, ...input },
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

    listSessionHistory(
      params: { page?: number; limit?: number } = {},
      signal?: AbortSignal,
    ): Promise<ApiClientResult<LoginHistoryPage>> {
      return client.requestV1<LoginHistoryPage>('/auth/session-history', {
        method: 'GET',
        params,
        signal,
      });
    },

    revokeSession(
      sessionId: string,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<{ revoked: boolean; sessionId: string }>> {
      return client.requestV1<{ revoked: boolean; sessionId: string }>(
        `/auth/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: 'DELETE',
          signal,
        },
      );
    },
  };
}

export const authService = createAuthService();
