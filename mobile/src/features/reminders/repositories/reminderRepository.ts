import type { ApiClient } from '../../../infrastructure/api/apiClient';
import type { ApiClientResult } from '../../../shared/types/api';
import type {
  CreateReminderPayload,
  ReminderDetailResult,
  ReminderDto,
  ReminderListPage,
  ReminderListQueryParams,
  UpdateReminderPayload,
} from '../types/reminder.types';

export interface ReminderRepository {
  createReminder(
    payload: CreateReminderPayload,
    idempotencyKey: string,
    signal?: AbortSignal,
  ): Promise<ApiClientResult<{ reminder: ReminderDto }>>;
  listReminders(
    params: ReminderListQueryParams,
    signal?: AbortSignal,
  ): Promise<ApiClientResult<ReminderListPage>>;
  getReminderById(
    reminderId: string,
    signal?: AbortSignal,
  ): Promise<ApiClientResult<ReminderDetailResult>>;
  updateReminder(
    reminderId: string,
    payload: UpdateReminderPayload,
    signal?: AbortSignal,
  ): Promise<ApiClientResult<{ reminder: ReminderDto }>>;
  deleteReminder(
    reminderId: string,
    version?: number,
    signal?: AbortSignal,
  ): Promise<ApiClientResult<undefined>>;
}

export function createApiReminderRepository(
  client: ApiClient,
): ReminderRepository {
  return {
    createReminder(payload, idempotencyKey, signal) {
      return client.requestV1<{ reminder: ReminderDto }, CreateReminderPayload>(
        '/reminders',
        {
          method: 'POST',
          data: payload,
          headers: { 'Idempotency-Key': idempotencyKey },
          signal,
          retrySafeOn401: true,
        },
      );
    },

    listReminders(params, signal) {
      return client.requestV1<ReminderListPage>('/reminders', {
        method: 'GET',
        params: {
          taskId: params.taskId,
          status: params.status,
          sort: params.sort ?? 'scheduledAt_asc',
          limit: params.limit ?? 20,
          cursor: params.cursor,
        },
        signal,
      });
    },

    getReminderById(reminderId, signal) {
      return client.requestV1<ReminderDetailResult>(
        `/reminders/${reminderId}`,
        {
          method: 'GET',
          signal,
        },
      );
    },

    updateReminder(reminderId, payload, signal) {
      return client.requestV1<{ reminder: ReminderDto }, UpdateReminderPayload>(
        `/reminders/${reminderId}`,
        {
          method: 'PATCH',
          data: payload,
          signal,
        },
      );
    },

    deleteReminder(reminderId, version, signal) {
      return client.requestV1<undefined>(`/reminders/${reminderId}`, {
        method: 'DELETE',
        headers: version !== undefined ? { 'If-Match': `"${version}"` } : {},
        signal,
      });
    },
  };
}
