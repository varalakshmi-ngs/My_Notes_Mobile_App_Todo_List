import type { ApiClient } from '../../../infrastructure/api/apiClient';
import type { NormalizedApiError } from '../../../shared/types/api';
import { createApiReminderRepository } from '../repositories/reminderRepository';
import type {
  CreateReminderPayload,
  ReminderDetailResult,
  ReminderDto,
  ReminderListPage,
  ReminderListQueryParams,
  UpdateReminderPayload,
} from '../types/reminder.types';

export class ReminderApiError extends Error {
  public readonly apiError: NormalizedApiError;

  constructor(apiError: NormalizedApiError) {
    super(apiError.message);
    this.name = 'ReminderApiError';
    this.apiError = apiError;
  }
}

export function createReminderService(client: ApiClient) {
  const repo = createApiReminderRepository(client);

  return {
    async fetchRemindersPage(
      params: ReminderListQueryParams,
      signal?: AbortSignal,
    ): Promise<ReminderListPage> {
      const res = await repo.listReminders(params, signal);
      if (!res.ok) {
        throw new ReminderApiError(res);
      }
      return res.data;
    },

    async fetchReminderDetail(
      reminderId: string,
      signal?: AbortSignal,
    ): Promise<ReminderDetailResult> {
      const res = await repo.getReminderById(reminderId, signal);
      if (!res.ok) {
        throw new ReminderApiError(res);
      }
      return res.data;
    },

    async createReminder(
      payload: CreateReminderPayload,
      idempotencyKey: string,
      signal?: AbortSignal,
    ): Promise<ReminderDto> {
      const res = await repo.createReminder(payload, idempotencyKey, signal);
      if (!res.ok) {
        throw new ReminderApiError(res);
      }
      return res.data.reminder;
    },

    async updateReminder(
      reminderId: string,
      payload: UpdateReminderPayload,
      signal?: AbortSignal,
    ): Promise<ReminderDto> {
      const res = await repo.updateReminder(reminderId, payload, signal);
      if (!res.ok) {
        throw new ReminderApiError(res);
      }
      return res.data.reminder;
    },

    async deleteReminder(
      reminderId: string,
      version?: number,
      signal?: AbortSignal,
    ): Promise<void> {
      const res = await repo.deleteReminder(reminderId, version, signal);
      if (!res.ok) {
        throw new ReminderApiError(res);
      }
    },
  };
}
