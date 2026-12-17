import type { ApiClient } from '../../../infrastructure/api/apiClient';
import { generateOperationId } from '../../../shared/security/idGenerator';
import type { NormalizedApiError } from '../../../shared/types/api';
import { createTaskRepository } from '../repositories/taskRepository';
import type {
  CreateTaskPayload,
  DashboardSummaryDto,
  TaskDto,
  TaskListPageDto,
  TaskListQueryParams,
  UpdateTaskPayload,
} from '../types/task.types';

export class TaskApiError extends Error {
  public readonly apiError: NormalizedApiError;

  constructor(apiError: NormalizedApiError) {
    super(apiError.message);
    this.name = 'TaskApiError';
    this.apiError = apiError;
  }
}

export function generateCreateIdempotencyKey(): string {
  return `task-create-${generateOperationId()}`;
}

export function createTaskService(client: ApiClient) {
  const repo = createTaskRepository(client);

  return {
    async fetchDashboardSummary(
      signal?: AbortSignal,
    ): Promise<DashboardSummaryDto> {
      const res = await repo.listTasks(
        { limit: 1, includeSummary: true },
        signal,
      );
      if (!res.ok) {
        throw new TaskApiError(res);
      }
      return (
        res.data.summary ?? {
          total: 0,
          byStatus: { pending: 0, in_progress: 0, completed: 0 },
          overdueCount: 0,
          overduePreview: [],
        }
      );
    },

    async fetchTasksPage(
      params: TaskListQueryParams,
      signal?: AbortSignal,
    ): Promise<TaskListPageDto> {
      const res = await repo.listTasks(params, signal);
      if (!res.ok) {
        throw new TaskApiError(res);
      }
      return res.data;
    },

    async fetchTaskDetail(
      taskId: string,
      signal?: AbortSignal,
    ): Promise<TaskDto> {
      const res = await repo.getTaskById(taskId, signal);
      if (!res.ok) {
        throw new TaskApiError(res);
      }
      return res.data.task;
    },

    async createTask(
      payload: CreateTaskPayload,
      idempotencyKey: string,
      signal?: AbortSignal,
    ): Promise<TaskDto> {
      const res = await repo.createTask(payload, idempotencyKey, signal);
      if (!res.ok) {
        throw new TaskApiError(res);
      }
      return res.data.task;
    },

    async updateTask(
      taskId: string,
      payload: UpdateTaskPayload,
      signal?: AbortSignal,
    ): Promise<TaskDto> {
      const res = await repo.updateTask(taskId, payload, signal);
      if (!res.ok) {
        throw new TaskApiError(res);
      }
      return res.data.task;
    },

    async completeTask(
      taskId: string,
      version: number,
      signal?: AbortSignal,
    ): Promise<TaskDto> {
      const res = await repo.completeTask(taskId, version, signal);
      if (!res.ok) {
        throw new TaskApiError(res);
      }
      return res.data.task;
    },

    async deleteTask(
      taskId: string,
      version: number,
      signal?: AbortSignal,
    ): Promise<void> {
      const res = await repo.deleteTask(taskId, version, signal);
      if (!res.ok) {
        throw new TaskApiError(res);
      }
    },
  };
}
