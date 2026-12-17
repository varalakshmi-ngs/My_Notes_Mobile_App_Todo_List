import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { accountDatabaseManager } from '../../../database/accountDatabaseManager';
import { localReminderRepository } from '../../../database/repositories/localReminderRepository';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationAdapter,
  type NotificationPermissionStatus,
  type NotificationPreferences,
} from '../../../infrastructure/notifications/notificationAdapter';
import { useNotificationAdapter } from '../../../infrastructure/notifications/NotificationAdapterContext';
import { reconcileLocalReminderSchedules } from '../../../infrastructure/notifications/scheduleReconciler';
import { syncEngine } from '../../../services/sync/syncEngine';
import { useAuth } from '../../auth/hooks/useAuth';
import { generateOperationId } from '../../../shared/security/idGenerator';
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
  return `mob-rem-${generateOperationId()}`;
}

export function useUpcomingRemindersQuery() {
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const service = useMemo(() => createReminderService(client), [client]);

  return useQuery({
    queryKey: reminderKeys(userId).upcoming,
    queryFn: async ({ signal }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        const localItems = await localReminderRepository.listReminders(userId, {
          status: 'scheduled',
          sort: 'scheduledAt_asc',
          limit: 20,
        });
        if (localItems.length > 0 || !syncEngine.getSnapshot().isOnline) {
          return {
            items: localItems,
            page: {
              limit: 20,
              hasMore: false,
              nextCursor: null,
              sort: 'scheduledAt_asc' as const,
            },
          };
        }
      }
      const remote = await service.fetchRemindersPage(
        { status: 'scheduled', sort: 'scheduledAt_asc', limit: 20 },
        signal,
      );
      if (accountDatabaseManager.isOpenForUser(userId)) {
        await localReminderRepository.upsertFromServer(userId, remote.items);
      }
      return remote;
    },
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
    queryFn: async ({ pageParam, signal }) => {
      if (accountDatabaseManager.isOpenForUser(userId) && pageParam === undefined) {
        const localItems = await localReminderRepository.listReminders(
          userId,
          filters,
        );
        if (localItems.length > 0 || !syncEngine.getSnapshot().isOnline) {
          return {
            items: localItems,
            page: {
              limit: filters.limit ?? 50,
              hasMore: false,
              nextCursor: null,
              sort: filters.sort ?? 'scheduledAt_asc',
            },
          };
        }
      }
      const remote = await service.fetchRemindersPage(
        { ...filters, cursor: pageParam },
        signal,
      );
      if (accountDatabaseManager.isOpenForUser(userId)) {
        await localReminderRepository.upsertFromServer(userId, remote.items);
      }
      return remote;
    },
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
    queryFn: async ({ signal }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        const localItems = await localReminderRepository.listReminders(userId, {
          taskId,
          sort: 'scheduledAt_asc',
          limit: 20,
        });
        if (localItems.length > 0 || !syncEngine.getSnapshot().isOnline) {
          return {
            items: localItems,
            page: {
              limit: 20,
              hasMore: false,
              nextCursor: null,
              sort: 'scheduledAt_asc' as const,
            },
          };
        }
      }
      const remote = await service.fetchRemindersPage(
        { taskId, sort: 'scheduledAt_asc', limit: 20 },
        signal,
      );
      if (accountDatabaseManager.isOpenForUser(userId)) {
        await localReminderRepository.upsertFromServer(userId, remote.items);
      }
      return remote;
    },
    enabled: userId.length > 0 && taskId.length > 0,
  });
}

export function useReminderDetailQuery(reminderId: string) {
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const service = useMemo(() => createReminderService(client), [client]);

  return useQuery({
    queryKey: reminderKeys(userId).detail(reminderId),
    queryFn: async ({ signal }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        const local = await localReminderRepository.getReminderById(
          userId,
          reminderId,
        );
        if (local !== null) {
          return { reminder: local, latestOccurrence: null };
        }
      }
      return service.fetchReminderDetail(reminderId, signal);
    },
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
      const items = accountDatabaseManager.isOpenForUser(userId)
        ? await localReminderRepository.listReminders(userId, {
            status: 'scheduled',
            sort: 'scheduledAt_asc',
            limit: 50,
          })
        : (
            await service.fetchRemindersPage({
              status: 'scheduled',
              sort: 'scheduledAt_asc',
              limit: 50,
            })
          ).items;
      await reconcileLocalReminderSchedules({
        adapter,
        reminders: items,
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
    mutationFn: async (vars: {
      payload: CreateReminderPayload;
      idempotencyKey: string;
    }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        const local = await localReminderRepository.createReminderOffline(
          userId,
          vars.payload,
          vars.idempotencyKey,
        );
        await syncEngine.refreshCounts();
        void syncEngine.triggerSync('mutation');
        return local;
      }
      return service.createReminder(vars.payload, vars.idempotencyKey);
    },
    onSuccess: async () => {
      await invalidateUserReminders();
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (vars: {
      reminderId: string;
      payload: UpdateReminderPayload;
    }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        const local = await localReminderRepository.updateReminderOffline(
          userId,
          vars.reminderId,
          vars.payload,
        );
        await syncEngine.refreshCounts();
        void syncEngine.triggerSync('mutation');
        return local;
      }
      return service.updateReminder(vars.reminderId, vars.payload);
    },
    onSuccess: async updated => {
      await invalidateUserReminders(updated.id);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (vars: { reminderId: string; version?: number }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        await localReminderRepository.deleteReminderOffline(
          userId,
          vars.reminderId,
        );
        await syncEngine.refreshCounts();
        void syncEngine.triggerSync('mutation');
        return;
      }
      return service.deleteReminder(vars.reminderId, vars.version);
    },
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
