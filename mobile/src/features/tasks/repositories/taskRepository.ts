import {
  apiClient,
  type ApiClient,
} from '../../../infrastructure/api/apiClient';
import type { ApiClientResult } from '../../../shared/types/api';
import type {
  CreateTaskPayload,
  TaskDto,
  TaskListPageDto,
  TaskListQueryParams,
  UpdateTaskPayload,
} from '../types/task.types';

export function createTaskRepository(client: ApiClient = apiClient) {
  return {
    listTasks(
      params: TaskListQueryParams,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<TaskListPageDto>> {
      const query: Record<string, string | number | boolean | undefined> = {
        status: params.status,
        priority: params.priority,
        category: params.category,
        overdue: params.overdue === true ? 'true' : undefined,
        search: params.search,
        sort: params.sort,
        limit: params.limit,
        cursor: params.cursor,
        includeSummary: params.includeSummary === true ? 'true' : undefined,
      };

      return client.requestV1<TaskListPageDto>('/tasks', {
        method: 'GET',
        params: query,
        signal,
      });
    },

    getTaskById(
      taskId: string,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<{ task: TaskDto }>> {
      return client.requestV1<{ task: TaskDto }>(`/tasks/${taskId}`, {
        method: 'GET',
        signal,
      });
    },

    createTask(
      payload: CreateTaskPayload,
      idempotencyKey: string,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<{ task: TaskDto }>> {
      return client.requestV1<{ task: TaskDto }, CreateTaskPayload>('/tasks', {
        method: 'POST',
        data: payload,
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        signal,
        retrySafeOn401: true,
      });
    },

    updateTask(
      taskId: string,
      payload: UpdateTaskPayload,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<{ task: TaskDto }>> {
      return client.requestV1<{ task: TaskDto }, UpdateTaskPayload>(
        `/tasks/${taskId}`,
        {
          method: 'PATCH',
          data: payload,
          signal,
        },
      );
    },

    completeTask(
      taskId: string,
      version: number,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<{ task: TaskDto }>> {
      return client.requestV1<{ task: TaskDto }, { version: number }>(
        `/tasks/${taskId}/complete`,
        {
          method: 'PATCH',
          data: { version },
          signal,
          retrySafeOn401: true,
        },
      );
    },

    deleteTask(
      taskId: string,
      version: number,
      signal?: AbortSignal,
    ): Promise<ApiClientResult<void>> {
      return client.requestV1<void>(`/tasks/${taskId}`, {
        method: 'DELETE',
        headers: {
          'If-Match': `"${version}"`,
        },
        signal,
      });
    },
  };
}
