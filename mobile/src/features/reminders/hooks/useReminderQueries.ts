import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationAdapter,
  type NotificationPermissionStatus,
  type NotificationPreferences,
} from '../../../infrastructure/notifications/notificationAdapter';
import { useNotificationAdapter } from '../../../infrastructure/notifications/NotificationAdapterContext';
import { reconcileLocalReminderSchedules } from '../../../infrastructure/notifications/scheduleReconciler';
import { useAuth } from '../../auth/hooks/useAuth';
import { notificationInboxKeys } from '../../notifications/useNotificationInbox';
import { taskKeys } from '../../tasks/hooks/useTaskQueries';
import { createReminderService } from '../services/reminderService';
import type {
  CreateReminderPayload,
  ReminderListQueryParams,
  UpdateReminderPayload,
} from '../types/reminder.types';

export function reminderKeys(userId: string) {
  return {
    all: ['reminders', userId] as const,
    upcoming: ['reminders', userId, 'upcoming'] as const,
    lists: ['reminders', userId, 'list'] as const,
    list: (filters: Omit<ReminderListQueryParams, 'cursor'>) =>
      ['reminders', userId, 'list', filters] as const,
    byTask: (taskId: string) => ['reminders', userId, 'task', taskId] as const,
    details: ['reminders', userId, 'detail'] as const,
    detail: (reminderId: string) =>
      ['reminders', userId, 'detail', reminderId] as const,
  };
}

export function generateCreateReminderIdempotencyKey(): string {
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 12).padEnd(10, '0');
  return `mob-rem-${timePart}-${randPart}`;
}

export function useUpcomingRemindersQuery() {
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const service = useMemo(() => createReminderService(client), [client]);

  return useQuery({
    queryKey: reminderKeys(userId).upcoming,
    queryFn: ({ signal }) =>
      service.fetchRemindersPage(
        { status: 'scheduled', sort: 'scheduledAt_asc', limit: 20 },
        signal,
      ),
    enabled: userId.length > 0,
  });
}

export function useInfiniteRemindersQuery(
  filters: Omit<ReminderListQueryParams, 'cursor'>,
) {
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const service = useMemo(() => createReminderService(client), [client]);

  return useInfiniteQuery({
    queryKey: reminderKeys(userId).list(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      service.fetchRemindersPage({ ...filters, cursor: pageParam }, signal),
    getNextPageParam: lastPage => lastPage.page.nextCursor ?? undefined,
    enabled: userId.length > 0,
  });
}

export function useTaskRemindersQuery(taskId: string) {
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const service = useMemo(() => createReminderService(client), [client]);

  return useQuery({
    queryKey: reminderKeys(userId).byTask(taskId),
    queryFn: ({ signal }) =>
      service.fetchRemindersPage(
        { taskId, sort: 'scheduledAt_asc', limit: 20 },
        signal,
      ),
    enabled: userId.length > 0 && taskId.length > 0,
  });
}

export function useReminderDetailQuery(reminderId: string) {
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const service = useMemo(() => createReminderService(client), [client]);

  return useQuery({
    queryKey: reminderKeys(userId).detail(reminderId),
    queryFn: ({ signal }) => service.fetchReminderDetail(reminderId, signal),
    enabled: userId.length > 0 && reminderId.length > 0,
  });
}

export function useNotificationState(overrideAdapter?: NotificationAdapter) {
  const contextAdapter = useNotificationAdapter();
  const adapter = overrideAdapter ?? contextAdapter;
  const { user } = useAuth();
  const userId = user?.id;
  const [permissionStatus, setPermissionStatus] =
    useState<NotificationPermissionStatus>('denied');
  const [preferences, setPreferencesState] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES,
  );
  const [loaded, setLoaded] = useState(false);

  const refreshState = useCallback(async () => {
    const [perm, prefs] = await Promise.all([
      adapter.getPermissionStatus(),
      adapter.getPreferences(userId),
    ]);
    setPermissionStatus(perm);
    setPreferencesState(prefs);
    setLoaded(true);
    return { perm, prefs };
  }, [adapter, userId]);

  useEffect(() => {
    refreshState().catch(() => undefined);
  }, [refreshState]);

  const requestPermission = useCallback(async () => {
    const perm = await adapter.requestPermission();
    setPermissionStatus(perm);
    return perm;
  }, [adapter]);

  const updatePreferences = useCallback(
    async (next: NotificationPreferences) => {
      await adapter.setPreferences(next, userId);
      setPreferencesState(next);
    },
    [adapter, userId],
  );

  return {
    loaded,
    permissionStatus,
    preferences,
    refreshState,
    requestPermission,
    updatePreferences,
  };
}

export function useReminderMutations(overrideAdapter?: NotificationAdapter) {
  const contextAdapter = useNotificationAdapter();
  const adapter = overrideAdapter ?? contextAdapter;
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const queryClient = useQueryClient();
  const service = useMemo(() => createReminderService(client), [client]);

  const syncLocalScheduleFromServer = useCallback(async () => {
    if (userId.length === 0) {
      return;
    }
    try {
      const page = await service.fetchRemindersPage({
        status: 'scheduled',
        sort: 'scheduledAt_asc',
        limit: 50,
      });
      await reconcileLocalReminderSchedules({
        adapter,
        reminders: page.items,
        userId,
      });
    } catch {
      // Non-fatal: server remains authoritative and next foreground/refresh reconciles
    }
  }, [adapter, service, userId]);

  const invalidateUserReminders = useCallback(
    async (reminderId?: string) => {
      if (userId.length === 0) {
        return;
      }
      const rKeys = reminderKeys(userId);
      const tKeys = taskKeys(userId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: rKeys.all }),
        queryClient.invalidateQueries({
          queryKey: notificationInboxKeys(userId),
        }),
        queryClient.invalidateQueries({ queryKey: tKeys.dashboard }),
        ...(reminderId !== undefined
          ? [
              queryClient.invalidateQueries({
                queryKey: rKeys.detail(reminderId),
              }),
            ]
          : []),
      ]);
      await syncLocalScheduleFromServer();
    },
    [queryClient, syncLocalScheduleFromServer, userId],
  );

  const createMutation = useMutation({
    mutationFn: (vars: {
      payload: CreateReminderPayload;
      idempotencyKey: string;
    }) => service.createReminder(vars.payload, vars.idempotencyKey),
    onSuccess: async () => {
      await invalidateUserReminders();
    },
  });

  const updateMutation = useMutation({
    mutationFn: (vars: {
      reminderId: string;
      payload: UpdateReminderPayload;
    }) => service.updateReminder(vars.reminderId, vars.payload),
    onSuccess: async updated => {
      await invalidateUserReminders(updated.id);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (vars: { reminderId: string; version?: number }) =>
      service.deleteReminder(vars.reminderId, vars.version),
    onSuccess: async (_data, vars) => {
      if (userId.length > 0) {
        queryClient.removeQueries({
          queryKey: reminderKeys(userId).detail(vars.reminderId),
        });
      }
      await invalidateUserReminders();
    },
  });

  return {
    createMutation,
    updateMutation,
    deleteMutation,
    syncLocalScheduleFromServer,
  };
}
