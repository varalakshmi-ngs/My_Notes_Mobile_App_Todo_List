import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  apiClient,
  type ApiClient,
} from '../../../infrastructure/api/apiClient';
import {
  SessionManager,
  type SessionSnapshot,
} from '../../../infrastructure/auth/sessionManager';
import {
  defaultNotificationAdapter,
  type NotificationAdapter,
} from '../../../infrastructure/notifications/notificationAdapter';
import { clearAllLocalReminders } from '../../../infrastructure/notifications/scheduleReconciler';
import {
  KeychainSecureSessionStorage,
  type SecureSessionStorage,
} from '../../../infrastructure/storage/secureSessionStorage';
import type { ApiClientResult } from '../../../shared/types/api';
import {
  createAuthService,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from '../services/authService';
import type {
  AuthLogoutOutcome,
  AuthTokenBundle,
  SafeUser,
} from '../types/auth.types';

export interface AuthContextValue {
  status: SessionSnapshot['status'];
  user: SafeUser | null;
  notice: string | null;
  errorRequestId: string | null;
  client: ApiClient;
  signIn: (
    input: LoginInput,
    signal?: AbortSignal,
  ) => Promise<ApiClientResult<AuthTokenBundle>>;
  register: (
    input: RegisterInput,
    signal?: AbortSignal,
  ) => Promise<ApiClientResult<{ user: SafeUser }>>;
  signOut: () => Promise<AuthLogoutOutcome>;
  retryBootstrap: () => Promise<void>;
  forgotPassword: (
    email: string,
    signal?: AbortSignal,
  ) => Promise<ApiClientResult<undefined>>;
  resetPassword: (
    input: ResetPasswordInput,
    signal?: AbortSignal,
  ) => Promise<ApiClientResult<undefined>>;
  refreshCurrentUser: () => Promise<ApiClientResult<{ user: SafeUser }>>;
  clearNotice: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  children: React.ReactNode;
  client?: ApiClient;
  storage?: SecureSessionStorage;
  sessionManager?: SessionManager;
  notificationAdapter?: NotificationAdapter;
  skipInitialBootstrap?: boolean;
}

export function AuthProvider({
  children,
  client = apiClient,
  storage,
  sessionManager,
  notificationAdapter = defaultNotificationAdapter,
  skipInitialBootstrap = false,
}: AuthProviderProps) {
  const manager = useMemo(() => {
    if (sessionManager !== undefined) {
      return sessionManager;
    }
    const resolvedStorage =
      storage ?? new KeychainSecureSessionStorage(client.getEnvConfig().appEnv);
    return new SessionManager({
      apiClient: client,
      storage: resolvedStorage,
    });
  }, [client, sessionManager, storage]);

  const queryClient = useQueryClient();
  const authApi = useMemo(() => createAuthService(client), [client]);
  const [snapshot, setSnapshot] = useState<SessionSnapshot>(() =>
    manager.getSnapshot(),
  );
  const [transientNotice, setTransientNotice] = useState<string | null>(null);
  const previousUserIdRef = useRef<string | null>(snapshot.user?.id ?? null);

  useEffect(() => {
    const nextUserId = snapshot.user?.id ?? null;
    if (
      previousUserIdRef.current !== null &&
      previousUserIdRef.current !== nextUserId
    ) {
      queryClient.cancelQueries().catch(() => undefined);
      queryClient.removeQueries({
        queryKey: ['tasks', previousUserIdRef.current],
      });
      queryClient.removeQueries({
        queryKey: ['reminders', previousUserIdRef.current],
      });
      clearAllLocalReminders(notificationAdapter).catch(() => undefined);
    }
    previousUserIdRef.current = nextUserId;
  }, [notificationAdapter, queryClient, snapshot.user?.id]);

  useEffect(() => {
    setSnapshot(manager.getSnapshot());
    const unsubscribe = manager.subscribe(next => {
      setSnapshot(next);
    });
    if (!skipInitialBootstrap) {
      manager.bootstrap().catch(() => undefined);
    }
    return unsubscribe;
  }, [manager, skipInitialBootstrap]);

  const signIn = useCallback(
    async (
      input: LoginInput,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<AuthTokenBundle>> => {
      setTransientNotice(null);
      const res = await authApi.login(input, signal);
      if (!res.ok) {
        return res;
      }

      const persisted = await manager.signInWithBundle(res.data);
      if (!persisted.ok) {
        return {
          ok: false,
          kind: 'unknown',
          status: undefined,
          code: 'SECURE_STORAGE_FAILED',
          message: persisted.message,
          requestId: res.requestId,
          details: undefined,
        };
      }
      return res;
    },
    [authApi, manager],
  );

  const register = useCallback(
    (input: RegisterInput, signal?: AbortSignal) =>
      authApi.register(input, signal),
    [authApi],
  );

  const signOut = useCallback(async () => {
    setTransientNotice(null);
    await queryClient.cancelQueries();
    queryClient.clear();
    await clearAllLocalReminders(notificationAdapter).catch(() => undefined);
    return manager.logout();
  }, [manager, notificationAdapter, queryClient]);

  const retryBootstrap = useCallback(() => {
    setTransientNotice(null);
    return manager.bootstrap();
  }, [manager]);

  const forgotPassword = useCallback(
    (email: string, signal?: AbortSignal) =>
      authApi.forgotPassword(email, signal),
    [authApi],
  );

  const resetPassword = useCallback(
    (input: ResetPasswordInput, signal?: AbortSignal) =>
      authApi.resetPassword(input, signal),
    [authApi],
  );

  const refreshCurrentUser = useCallback(
    () => manager.refreshCurrentUser(),
    [manager],
  );

  const clearNotice = useCallback(() => {
    setTransientNotice(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status: snapshot.status,
      user: snapshot.user,
      notice: transientNotice ?? snapshot.notice,
      errorRequestId: snapshot.errorRequestId,
      client,
      signIn,
      register,
      signOut,
      retryBootstrap,
      forgotPassword,
      resetPassword,
      refreshCurrentUser,
      clearNotice,
    }),
    [
      clearNotice,
      client,
      forgotPassword,
      refreshCurrentUser,
      register,
      resetPassword,
      retryBootstrap,
      signIn,
      signOut,
      snapshot.errorRequestId,
      snapshot.notice,
      snapshot.status,
      snapshot.user,
      transientNotice,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (ctx === null) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
