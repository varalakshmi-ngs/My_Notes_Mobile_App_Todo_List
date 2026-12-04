import { useMemo } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useNotificationAdapter } from '../../../infrastructure/notifications/NotificationAdapterContext';
import { reconcileLocalReminderSchedules } from '../../../infrastructure/notifications/scheduleReconciler';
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
    queryFn: ({ signal }) => service.fetchDashboardSummary(signal),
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
    queryFn: ({ pageParam, signal }) =>
      service.fetchTasksPage(
        {
          ...filters,
          cursor: pageParam,
        },
        signal,
      ),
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
    queryFn: ({ signal }) => service.fetchTaskDetail(taskId, signal),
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
    mutationFn: (vars: {
      payload: CreateTaskPayload;
      idempotencyKey: string;
    }) => service.createTask(vars.payload, vars.idempotencyKey),
    onSuccess: async () => {
      await invalidateUserTasks();
    },
  });

  const updateMutation = useMutation({
    mutationFn: (vars: { taskId: string; payload: UpdateTaskPayload }) =>
      service.updateTask(vars.taskId, vars.payload),
    onSuccess: async updated => {
      await invalidateUserTasks(updated.id);
    },
  });

  const completeMutation = useMutation({
    mutationFn: (vars: { taskId: string; version: number }) =>
      service.completeTask(vars.taskId, vars.version),
    onSuccess: async updated => {
      await invalidateUserTasks(updated.id);
      await syncLocalSchedules();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (vars: { taskId: string; version: number }) =>
      service.deleteTask(vars.taskId, vars.version),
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
