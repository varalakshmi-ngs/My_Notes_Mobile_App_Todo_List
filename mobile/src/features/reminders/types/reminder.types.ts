export type ReminderStatus = 'scheduled' | 'sent' | 'cancelled' | 'failed';

export type ReminderCancelReason =
  | 'user_cancelled'
  | 'task_completed'
  | 'task_deleted'
  | 'user_inactive';

export type ReminderSortOption =
  | 'scheduledAt_asc'
  | 'scheduledAt_desc'
  | 'createdAt_desc';

export type RepeatRuleType = 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export interface ReminderDto {
  id: string;
  taskId: string | null;
  title: string | null;
  taskTitle: string | null;
  scheduledAt: string;
  timezone: string;
  anchorLocalDateTime: string;
  repeatRule: string;
  status: ReminderStatus;
  lastTriggeredAt: string | null;
  cancelReason: ReminderCancelReason | null;
  lastErrorCode: string | null;
  lastErrorAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface OccurrenceSummaryDto {
  id: string;
  status:
    | 'scheduled'
    | 'processing'
    | 'retry_wait'
    | 'sent'
    | 'cancelled'
    | 'dead_letter';
  reminderVersion: number;
  scheduledFor: string;
  attemptCount: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  sentAt: string | null;
  deliveryOutcome:
    | 'push_sent'
    | 'capture_delivered'
    | 'no_active_devices'
    | 'push_disabled'
    | 'cancelled'
    | 'dead_letter'
    | null;
  lastErrorCode: string | null;
  cancelReason: string | null;
}

export interface ReminderListPage {
  items: ReminderDto[];
  page: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
    sort: ReminderSortOption;
  };
}

export interface ReminderListQueryParams {
  taskId?: string;
  status?: ReminderStatus;
  sort?: ReminderSortOption;
  limit?: number;
  cursor?: string;
}

export interface CreateReminderPayload {
  taskId?: string | null;
  title?: string | null;
  scheduledAt: string;
  timezone: string;
  repeatRule: string;
}

export interface UpdateReminderPayload {
  version: number;
  title?: string | null;
  scheduledAt?: string;
  timezone?: string;
  repeatRule?: string;
}

export interface ReminderDetailResult {
  reminder: ReminderDto;
  latestOccurrence: OccurrenceSummaryDto | null;
}
