import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type { ReminderQueuePort } from '../jobs/reminderQueue.js';
import {
  toSafeReminderDto,
  type ReminderCancelReason,
  type ReminderStatus,
  type SafeReminderDto,
} from '../models/Reminder.model.js';
import {
  toSafeOccurrenceSummaryDto,
  type SafeOccurrenceSummaryDto,
} from '../models/ReminderOccurrence.model.js';
import {
  DuplicateReminderIdempotencyKeyError,
  type PersistedReminder,
  type ReminderCursorPosition,
  type ReminderRepository,
} from '../repositories/reminder.repository.js';
import type { ReminderOccurrenceRepository } from '../repositories/reminderOccurrence.repository.js';
import type { TaskRepository } from '../repositories/task.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { sha256Hex } from '../utils/crypto.js';
import { extractAnchorWallClock } from '../utils/recurrence.js';
import type {
  CreateReminderBodyInput,
  ListRemindersQueryInput,
  ReminderSortOption,
  UpdateReminderBodyInput,
} from '../validators/reminder.validator.js';

const PAST_TIME_GRACE_MS = 60_000;

export interface ReminderListPageResult {
  items: SafeReminderDto[];
  page: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
    sort: ReminderSortOption;
  };
}

interface EncodedReminderCursorPayload {
  v: 1;
  sort: ReminderSortOption;
  fh: string;
  sv: string;
  id: string;
}

function computeFilterHash(query: {
  taskId?: string | undefined;
  status?: ReminderStatus | undefined;
  from?: Date | undefined;
  to?: Date | undefined;
}): string {
  return sha256Hex(
    JSON.stringify({
      taskId: query.taskId ?? null,
      status: query.status ?? null,
      from: query.from ? query.from.toISOString() : null,
      to: query.to ? query.to.toISOString() : null,
    }),
  ).slice(0, 16);
}

function encodeCursor(
  reminder: PersistedReminder,
  sort: ReminderSortOption,
  filterHash: string,
): string {
  const sortValue =
    sort === 'createdAt_desc'
      ? reminder.createdAt.toISOString()
      : reminder.scheduledAt.toISOString();

  const payload: EncodedReminderCursorPayload = {
    v: 1,
    sort,
    fh: filterHash,
    sv: sortValue,
    id: String(reminder._id),
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodeAndVerifyCursor(
  rawCursor: string,
  expectedSort: ReminderSortOption,
  expectedFilterHash: string,
): ReminderCursorPosition {
  let parsed: unknown;
  try {
    const json = Buffer.from(rawCursor, 'base64url').toString('utf8');
    parsed = JSON.parse(json);
  } catch {
    throw new ApiError(400, 'Invalid pagination cursor', 'INVALID_CURSOR');
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new ApiError(400, 'Invalid pagination cursor', 'INVALID_CURSOR');
  }

  const candidate = parsed as Record<string, unknown>;
  if (
    candidate.v !== 1 ||
    candidate.sort !== expectedSort ||
    candidate.fh !== expectedFilterHash ||
    typeof candidate.id !== 'string' ||
    !mongoose.Types.ObjectId.isValid(candidate.id) ||
    typeof candidate.sv !== 'string' ||
    Number.isNaN(Date.parse(candidate.sv))
  ) {
    throw new ApiError(400, 'Pagination cursor does not match query parameters', 'INVALID_CURSOR');
  }

  return {
    sortValue: candidate.sv,
    id: candidate.id,
  };
}

function computeCreateRequestHash(input: CreateReminderBodyInput): string {
  return sha256Hex(
    JSON.stringify({
      taskId: input.taskId ?? null,
      title: input.title ?? null,
      scheduledAt: input.scheduledAt.toISOString(),
      timezone: input.timezone,
      repeatRule: input.repeatRule,
    }),
  );
}

export class ReminderService {
  constructor(
    private readonly reminders: ReminderRepository,
    private readonly occurrences: ReminderOccurrenceRepository,
    private readonly tasks: TaskRepository,
    private readonly queue: ReminderQueuePort,
    private readonly maxAttempts: number,
    private readonly logger: Logger,
  ) {}

  private async createAndEnqueueOccurrence(input: {
    reminder: PersistedReminder;
    runAt: Date;
  }): Promise<void> {
    const { occurrence } = await this.occurrences.createIdempotent({
      reminderId: input.reminder._id,
      userId: input.reminder.userId,
      taskId: input.reminder.taskId,
      reminderVersion: input.reminder.version,
      scheduledFor: input.runAt,
      maxAttempts: this.maxAttempts,
    });

    const enqueued = await this.queue.enqueueOccurrence({
      occurrenceId: String(occurrence._id),
      reminderId: String(input.reminder._id),
      userId: String(input.reminder.userId),
      runAt: input.runAt,
      attempt: occurrence.attemptCount,
    });

    if (enqueued) {
      await this.occurrences.markOutboxEnqueued(occurrence._id);
    }
  }

  private async resolveTaskTitlesMap(
    userId: mongoose.Types.ObjectId,
    reminders: PersistedReminder[],
  ): Promise<Map<string, string>> {
    const titleMap = new Map<string, string>();
    const linkedIds = reminders
      .map((r) => r.taskId)
      .filter((id): id is mongoose.Types.ObjectId => id !== null && id !== undefined);
    if (linkedIds.length === 0) {
      return titleMap;
    }
    const taskIds = Array.from(new Set(linkedIds.map((id) => String(id)))).map(
      (id) => new mongoose.Types.ObjectId(id),
    );
    const activeTasks = await this.tasks.findActiveTitlesByIdsForOwner(userId, taskIds);
    for (const t of activeTasks) {
      titleMap.set(String(t._id), t.title);
    }
    return titleMap;
  }

  async createReminder(input: {
    userId: string;
    body: CreateReminderBodyInput;
    idempotencyKey?: string;
    requestId: string;
  }): Promise<{ reminder: SafeReminderDto; replayed: boolean }> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const taskObjectId =
      input.body.taskId !== undefined && input.body.taskId !== null
        ? new mongoose.Types.ObjectId(input.body.taskId)
        : null;
    const requestHash =
      input.idempotencyKey !== undefined ? computeCreateRequestHash(input.body) : undefined;

    let linkedTaskTitle: string | null = null;
    if (taskObjectId !== null) {
      const existingTask = await this.tasks.findActiveByIdForOwner(taskObjectId, ownerId);
      if (existingTask === null) {
        throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND');
      }
      if (existingTask.status === 'completed') {
        throw new ApiError(
          409,
          'Cannot schedule a reminder on a completed task',
          'TASK_ALREADY_COMPLETED',
        );
      }
      linkedTaskTitle = existingTask.title;
    }

    const normalizedTitle = input.body.title ?? null;

    const now = new Date();
    if (input.body.scheduledAt.getTime() < now.getTime() - PAST_TIME_GRACE_MS) {
      throw new ApiError(
        422,
        'Reminder scheduledAt cannot be in the past',
        'REMINDER_TIME_IN_PAST',
        [{ field: 'body.scheduledAt', message: 'Reminder time must be in the future' }],
      );
    }

    const anchor = extractAnchorWallClock(input.body.scheduledAt, input.body.timezone);

    try {
      const created = await this.reminders.createReminder({
        userId: ownerId,
        taskId: taskObjectId,
        title: normalizedTitle,
        scheduledAt: input.body.scheduledAt,
        timezone: input.body.timezone,
        anchorLocalDateTime: anchor.localDateTime,
        repeatRule: input.body.repeatRule,
        ...(input.idempotencyKey !== undefined && requestHash !== undefined
          ? {
              createIdempotencyKey: input.idempotencyKey,
              createRequestHash: requestHash,
            }
          : {}),
      });

      await this.createAndEnqueueOccurrence({
        reminder: created,
        runAt: created.scheduledAt,
      });

      this.logger.info(
        {
          event: 'reminder.created',
          userId: input.userId,
          reminderId: String(created._id),
          taskId: input.body.taskId ?? null,
          standalone: taskObjectId === null,
          timezone: created.timezone,
          repeatRule: created.repeatRule,
          requestId: input.requestId,
        },
        'reminder_event',
      );

      return {
        reminder: toSafeReminderDto(created, linkedTaskTitle),
        replayed: false,
      };
    } catch (err) {
      if (
        err instanceof DuplicateReminderIdempotencyKeyError &&
        input.idempotencyKey !== undefined
      ) {
        const existing = await this.reminders.findByIdempotencyKey(ownerId, input.idempotencyKey);
        if (existing === null) {
          throw err;
        }
        if (existing.createRequestHash !== requestHash) {
          throw new ApiError(
            409,
            'Idempotency-Key was already used with a different request payload',
            'IDEMPOTENCY_KEY_CONFLICT',
          );
        }
        if (existing.deletedAt !== null) {
          throw new ApiError(
            409,
            'The reminder created by this Idempotency-Key has already been deleted',
            'IDEMPOTENCY_TARGET_DELETED',
          );
        }
        return {
          reminder: toSafeReminderDto(existing, linkedTaskTitle),
          replayed: true,
        };
      }
      throw err;
    }
  }

  async listReminders(input: {
    userId: string;
    query: ListRemindersQueryInput;
  }): Promise<ReminderListPageResult> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const filterHash = computeFilterHash({
      taskId: input.query.taskId,
      status: input.query.status,
      from: input.query.from,
      to: input.query.to,
    });

    const decodedCursor =
      input.query.cursor !== undefined
        ? decodeAndVerifyCursor(input.query.cursor, input.query.sort, filterHash)
        : undefined;

    const pageData = await this.reminders.listActiveForOwner({
      userId: ownerId,
      filters: {
        ...(input.query.taskId !== undefined
          ? { taskId: new mongoose.Types.ObjectId(input.query.taskId) }
          : {}),
        ...(input.query.status !== undefined ? { status: input.query.status } : {}),
        ...(input.query.from !== undefined ? { from: input.query.from } : {}),
        ...(input.query.to !== undefined ? { to: input.query.to } : {}),
      },
      sort: input.query.sort,
      limit: input.query.limit,
      cursor: decodedCursor,
    });

    const titleMap = await this.resolveTaskTitlesMap(ownerId, pageData.items);
    const lastItem = pageData.items[pageData.items.length - 1];
    const nextCursor =
      pageData.hasMore && lastItem !== undefined
        ? encodeCursor(lastItem, input.query.sort, filterHash)
        : null;

    return {
      items: pageData.items.map((item) =>
        toSafeReminderDto(item, item.taskId ? (titleMap.get(String(item.taskId)) ?? null) : null),
      ),
      page: {
        limit: input.query.limit,
        hasMore: pageData.hasMore,
        nextCursor,
        sort: input.query.sort,
      },
    };
  }

  async getReminderById(input: {
    userId: string;
    reminderId: string;
  }): Promise<{ reminder: SafeReminderDto; latestOccurrence: SafeOccurrenceSummaryDto | null }> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const reminderObjId = new mongoose.Types.ObjectId(input.reminderId);

    const reminder = await this.reminders.findActiveByIdForOwner(reminderObjId, ownerId);
    if (reminder === null) {
      throw new ApiError(404, 'Reminder not found', 'REMINDER_NOT_FOUND');
    }

    const [task, latestOcc] = await Promise.all([
      reminder.taskId ? this.tasks.findActiveByIdForOwner(reminder.taskId, ownerId) : null,
      this.occurrences.findLatestForReminder(reminder._id, ownerId),
    ]);

    return {
      reminder: toSafeReminderDto(reminder, task?.title ?? null),
      latestOccurrence: latestOcc !== null ? toSafeOccurrenceSummaryDto(latestOcc) : null,
    };
  }

  async updateReminder(input: {
    userId: string;
    reminderId: string;
    body: UpdateReminderBodyInput;
    requestId: string;
  }): Promise<SafeReminderDto> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const reminderObjId = new mongoose.Types.ObjectId(input.reminderId);

    const current = await this.reminders.findActiveByIdForOwner(reminderObjId, ownerId);
    if (current === null) {
      throw new ApiError(404, 'Reminder not found', 'REMINDER_NOT_FOUND');
    }

    let parentTaskTitle: string | null = null;
    if (current.taskId !== null) {
      const parentTask = await this.tasks.findActiveByIdForOwner(current.taskId, ownerId);
      if (parentTask === null) {
        throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND');
      }
      if (parentTask.status === 'completed') {
        throw new ApiError(
          409,
          'Cannot schedule a reminder on a completed task',
          'TASK_ALREADY_COMPLETED',
        );
      }
      parentTaskTitle = parentTask.title;
    } else if (input.body.title === null) {
      throw new ApiError(400, 'Standalone reminder requires a title', 'VALIDATION_ERROR');
    }

    const targetScheduledAt = input.body.scheduledAt ?? current.scheduledAt;
    const targetTimezone = input.body.timezone ?? current.timezone;
    const targetRepeatRule = input.body.repeatRule ?? current.repeatRule;

    const now = new Date();
    if (
      (input.body.scheduledAt !== undefined || current.status !== 'scheduled') &&
      targetScheduledAt.getTime() < now.getTime() - PAST_TIME_GRACE_MS
    ) {
      throw new ApiError(
        422,
        'Reminder scheduledAt cannot be in the past',
        'REMINDER_TIME_IN_PAST',
        [{ field: 'body.scheduledAt', message: 'Reminder time must be in the future' }],
      );
    }

    const anchor = extractAnchorWallClock(targetScheduledAt, targetTimezone);

    const updated = await this.reminders.updateActiveWithVersion({
      reminderId: reminderObjId,
      userId: ownerId,
      expectedVersion: input.body.version,
      patch: {
        ...(input.body.title !== undefined ? { title: input.body.title } : {}),
        scheduledAt: targetScheduledAt,
        timezone: targetTimezone,
        anchorLocalDateTime: anchor.localDateTime,
        repeatRule: targetRepeatRule,
        status: 'scheduled',
        cancelReason: null,
        lastErrorCode: null,
        lastErrorAt: null,
      },
    });

    if (updated === null) {
      const latest = await this.reminders.findActiveByIdForOwner(reminderObjId, ownerId);
      if (latest === null) {
        throw new ApiError(404, 'Reminder not found', 'REMINDER_NOT_FOUND');
      }
      throw new ApiError(409, 'Reminder has changed; reload and try again', 'VERSION_CONFLICT', [
        { field: 'version', message: `Current version is ${latest.version}` },
      ]);
    }

    const stalePending = await this.occurrences.listPendingForReminder(updated._id);
    await this.occurrences.cancelPendingForReminder(updated._id, 'rescheduled');
    await Promise.all(
      stalePending.map((occ) => this.queue.removeOccurrenceJobs(String(occ._id), occ.maxAttempts)),
    );

    await this.createAndEnqueueOccurrence({
      reminder: updated,
      runAt: updated.scheduledAt,
    });

    this.logger.info(
      {
        event: 'reminder.updated',
        userId: input.userId,
        reminderId: String(updated._id),
        version: updated.version,
        requestId: input.requestId,
      },
      'reminder_event',
    );

    return toSafeReminderDto(updated, parentTaskTitle);
  }

  async deleteReminder(input: {
    userId: string;
    reminderId: string;
    expectedVersion?: number;
    requestId: string;
  }): Promise<void> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const reminderObjId = new mongoose.Types.ObjectId(input.reminderId);

    const deleted = await this.reminders.softDeleteForOwner({
      reminderId: reminderObjId,
      userId: ownerId,
      deletedAt: new Date(),
      ...(input.expectedVersion !== undefined ? { expectedVersion: input.expectedVersion } : {}),
    });

    if (deleted === null) {
      if (input.expectedVersion !== undefined) {
        const current = await this.reminders.findActiveByIdForOwner(reminderObjId, ownerId);
        if (current !== null) {
          throw new ApiError(
            409,
            'Reminder has changed; reload and try again',
            'VERSION_CONFLICT',
            [{ field: 'version', message: `Current version is ${current.version}` }],
          );
        }
      }
      throw new ApiError(404, 'Reminder not found', 'REMINDER_NOT_FOUND');
    }

    const pending = await this.occurrences.listPendingForReminder(deleted._id);
    await this.occurrences.cancelPendingForReminder(deleted._id, 'user_cancelled');
    await Promise.all(
      pending.map((occ) => this.queue.removeOccurrenceJobs(String(occ._id), occ.maxAttempts)),
    );

    this.logger.info(
      {
        event: 'reminder.deleted',
        userId: input.userId,
        reminderId: String(deleted._id),
        version: deleted.version,
        requestId: input.requestId,
      },
      'reminder_event',
    );
  }

  async cancelRemindersForTask(input: {
    userId: string;
    taskId: string;
    reason: ReminderCancelReason;
    requestId: string;
  }): Promise<number> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const taskObjId = new mongoose.Types.ObjectId(input.taskId);

    const pendingOccs = await this.occurrences.listPendingForTask(ownerId, taskObjId);
    const [cancelledReminders] = await Promise.all([
      this.reminders.cancelActiveForTask({
        userId: ownerId,
        taskId: taskObjId,
        reason: input.reason,
      }),
      this.occurrences.cancelPendingForTask(ownerId, taskObjId, input.reason),
    ]);

    await Promise.all(
      pendingOccs.map((occ) => this.queue.removeOccurrenceJobs(String(occ._id), occ.maxAttempts)),
    );

    if (cancelledReminders > 0 || pendingOccs.length > 0) {
      this.logger.info(
        {
          event: 'reminder.task_cascade_cancelled',
          userId: input.userId,
          taskId: input.taskId,
          reason: input.reason,
          cancelledReminders,
          cancelledOccurrences: pendingOccs.length,
          requestId: input.requestId,
        },
        'reminder_event',
      );
    }

    return cancelledReminders;
  }
}
