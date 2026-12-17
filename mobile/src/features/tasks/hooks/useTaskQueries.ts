import { useMemo } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { accountDatabaseManager } from '../../../database/accountDatabaseManager';
import { localTaskRepository } from '../../../database/repositories/localTaskRepository';
import { useNotificationAdapter } from '../../../infrastructure/notifications/NotificationAdapterContext';
import { reconcileLocalReminderSchedules } from '../../../infrastructure/notifications/scheduleReconciler';
import { syncEngine } from '../../../services/sync/syncEngine';
import { useAuth } from '../../auth/hooks/useAuth';
import { createReminderService } from '../../reminders/services/reminderService';
import { createTaskService } from '../services/taskService';
import type {
  CreateTaskPayload,
  TaskListQueryParams,
  UpdateTaskPayload,
} from '../types/task.types';

export function taskKeys(userId: string) {
  return {
    all: ['tasks', userId] as const,
    dashboard: ['tasks', userId, 'dashboard'] as const,
    lists: ['tasks', userId, 'list'] as const,
    list: (filters: Omit<TaskListQueryParams, 'cursor' | 'includeSummary'>) =>
      ['tasks', userId, 'list', filters] as const,
    details: ['tasks', userId, 'detail'] as const,
    detail: (taskId: string) => ['tasks', userId, 'detail', taskId] as const,
  };
}

export function useDashboardSummaryQuery() {
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const service = useMemo(() => createTaskService(client), [client]);

  return useQuery({
    queryKey: taskKeys(userId).dashboard,
    queryFn: async ({ signal }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        const localSummary = await localTaskRepository.getDashboardSummary(userId);
        if (localSummary.total > 0 || !syncEngine.getSnapshot().isOnline) {
          return localSummary;
        }
      }
      const remote = await service.fetchDashboardSummary(signal);
      return remote;
    },
    enabled: userId.length > 0,
  });
}

export function useInfiniteTaskListQuery(
  filters: Omit<TaskListQueryParams, 'cursor' | 'includeSummary'>,
) {
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const service = useMemo(() => createTaskService(client), [client]);

  return useInfiniteQuery({
    queryKey: taskKeys(userId).list(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      if (accountDatabaseManager.isOpenForUser(userId) && pageParam === undefined) {
        const localItems = await localTaskRepository.listTasks(userId, filters);
        if (localItems.length > 0 || !syncEngine.getSnapshot().isOnline) {
          return {
            items: localItems,
            page: {
              limit: filters.limit ?? 50,
              hasMore: false,
              nextCursor: null,
              sort: filters.sort ?? 'createdAt_desc',
            },
          };
        }
      }
      const remotePage = await service.fetchTasksPage(
        {
          ...filters,
          cursor: pageParam,
        },
        signal,
      );
      if (accountDatabaseManager.isOpenForUser(userId)) {
        await localTaskRepository.upsertFromServer(userId, remotePage.items);
      }
      return remotePage;
    },
    getNextPageParam: lastPage => lastPage.page.nextCursor ?? undefined,
    enabled: userId.length > 0,
  });
}

export function useTaskDetailQuery(taskId: string) {
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const service = useMemo(() => createTaskService(client), [client]);

  return useQuery({
    queryKey: taskKeys(userId).detail(taskId),
    queryFn: async ({ signal }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        const local = await localTaskRepository.getTaskById(userId, taskId);
        if (local !== null || !syncEngine.getSnapshot().isOnline) {
          if (local !== null) {
            return local;
          }
        }
      }
      const remote = await service.fetchTaskDetail(taskId, signal);
      if (accountDatabaseManager.isOpenForUser(userId)) {
        await localTaskRepository.upsertFromServer(userId, [remote]);
      }
      return remote;
    },
    enabled: userId.length > 0 && taskId.length > 0,
  });
}

export function useTaskMutations() {
  const { user, client } = useAuth();
  const userId = user?.id ?? '';
  const queryClient = useQueryClient();
  const notificationAdapter = useNotificationAdapter();
  const service = useMemo(() => createTaskService(client), [client]);
  const reminderService = useMemo(
    () => createReminderService(client),
    [client],
  );

  const syncLocalSchedules = async () => {
    if (userId.length === 0) {
      return;
    }
    try {
      const page = await reminderService.fetchRemindersPage({
        status: 'scheduled',
        sort: 'scheduledAt_asc',
        limit: 50,
      });
      await reconcileLocalReminderSchedules({
        adapter: notificationAdapter,
        reminders: page.items,
        userId,
      });
    } catch {
      // Non-fatal: server cancellation is authoritative and foreground reconciles
    }
  };

  const invalidateUserTasks = async (taskId?: string) => {
    if (userId.length === 0) {
      return;
    }
    const keys = taskKeys(userId);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.dashboard }),
      queryClient.invalidateQueries({ queryKey: keys.lists }),
      queryClient.invalidateQueries({ queryKey: ['reminders', userId] }),
      ...(taskId !== undefined
        ? [queryClient.invalidateQueries({ queryKey: keys.detail(taskId) })]
        : []),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: async (vars: {
      payload: CreateTaskPayload;
      idempotencyKey: string;
    }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        const local = await localTaskRepository.createTaskOffline(
          userId,
          vars.payload,
          vars.idempotencyKey,
        );
        await syncEngine.refreshCounts();
        void syncEngine.triggerSync('mutation');
        return local;
      }
      return service.createTask(vars.payload, vars.idempotencyKey);
    },
    onSuccess: async () => {
      await invalidateUserTasks();
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (vars: { taskId: string; payload: UpdateTaskPayload }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        const local = await localTaskRepository.updateTaskOffline(
          userId,
          vars.taskId,
          vars.payload,
        );
        await syncEngine.refreshCounts();
        void syncEngine.triggerSync('mutation');
        return local;
      }
      return service.updateTask(vars.taskId, vars.payload);
    },
    onSuccess: async updated => {
      await invalidateUserTasks(updated.id);
    },
  });

  const completeMutation = useMutation({
    mutationFn: async (vars: { taskId: string; version: number }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        const local = await localTaskRepository.completeTaskOffline(
          userId,
          vars.taskId,
        );
        await syncEngine.refreshCounts();
        void syncEngine.triggerSync('mutation');
        return local;
      }
      return service.completeTask(vars.taskId, vars.version);
    },
    onSuccess: async updated => {
      await invalidateUserTasks(updated.id);
      await syncLocalSchedules();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (vars: { taskId: string; version: number }) => {
      if (accountDatabaseManager.isOpenForUser(userId)) {
        await localTaskRepository.deleteTaskOffline(userId, vars.taskId);
        await syncEngine.refreshCounts();
        void syncEngine.triggerSync('mutation');
        return;
      }
      return service.deleteTask(vars.taskId, vars.version);
    },
    onSuccess: async (_data, vars) => {
      if (userId.length > 0) {
        queryClient.removeQueries({
          queryKey: taskKeys(userId).detail(vars.taskId),
        });
      }
      await invalidateUserTasks();
      await syncLocalSchedules();
    },
  });

  return {
    createMutation,
    updateMutation,
    completeMutation,
    deleteMutation,
  };
}
