import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { NormalizedApiError } from '../../../shared/types/api';
import { createAuthService } from '../services/authService';
import type { ActiveSessionsPage } from '../types/auth.types';
import { useAuth } from './useAuth';

export class ActiveSessionsQueryError extends Error {
  public readonly apiError: NormalizedApiError;

  constructor(apiError: NormalizedApiError) {
    super(apiError.message);
    this.name = 'ActiveSessionsQueryError';
    this.apiError = apiError;
  }
}

export function activeSessionsQueryKey(userId: string | undefined) {
  return ['auth', 'sessions', userId ?? 'anonymous'] as const;
}

export function useActiveSessions(
  params: { page?: number; limit?: number } = {},
) {
  const { client, user, status } = useAuth();
  const authService = useMemo(() => createAuthService(client), [client]);
  const isAuthenticated = status === 'authenticated' && user !== null;

  return useQuery<ActiveSessionsPage, ActiveSessionsQueryError>({
    queryKey: [
      ...activeSessionsQueryKey(user?.id),
      params.page ?? 1,
      params.limit ?? 20,
    ],
    enabled: isAuthenticated,
    staleTime: 0,
    gcTime: 60_000,
    queryFn: async ({ signal }) => {
      const res = await authService.listSessions(params, signal);
      if (!res.ok) {
        throw new ActiveSessionsQueryError(res);
      }
      return res.data;
    },
  });
}
