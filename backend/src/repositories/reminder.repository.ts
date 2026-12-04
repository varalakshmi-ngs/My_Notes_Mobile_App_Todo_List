import mongoose from 'mongoose';
import {
  ReminderModel,
  type ReminderCancelReason,
  type ReminderStatus,
} from '../models/Reminder.model.js';
import type { ReminderSortOption } from '../validators/reminder.validator.js';

export class DuplicateReminderIdempotencyKeyError extends Error {
  constructor() {
    super('Reminder idempotency key already exists for this user');
    this.name = 'DuplicateReminderIdempotencyKeyError';
  }
}

export interface PersistedReminder {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  taskId: mongoose.Types.ObjectId | null;
  title: string | null;
  scheduledAt: Date;
  timezone: string;
  anchorLocalDateTime: string;
  repeatRule: string;
  status: ReminderStatus;
  lastTriggeredAt: Date | null;
  cancelReason: ReminderCancelReason | null;
  lastErrorCode: string | null;
  lastErrorAt: Date | null;
  version: number;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PersistedReminderWithIdempotency extends PersistedReminder {
  createIdempotencyKey?: string;
  createRequestHash?: string;
}

export interface ReminderListFilters {
  taskId?: mongoose.Types.ObjectId | undefined;
  status?: ReminderStatus | undefined;
  from?: Date | undefined;
  to?: Date | undefined;
}

export interface ReminderCursorPosition {
  sortValue: string;
  id: string;
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  return (err as { code?: unknown }).code === 11000;
}

function buildCursorPredicate(
  sort: ReminderSortOption,
  cursor: ReminderCursorPosition,
): Record<string, unknown> {
  const cursorId = new mongoose.Types.ObjectId(cursor.id);
  const cursorDate = new Date(cursor.sortValue);

  if (sort === 'scheduledAt_asc') {
    return {
      $or: [
        { scheduledAt: { $gt: cursorDate } },
        { scheduledAt: cursorDate, _id: { $gt: cursorId } },
      ],
    };
  }
  if (sort === 'scheduledAt_desc') {
    return {
      $or: [
        { scheduledAt: { $lt: cursorDate } },
        { scheduledAt: cursorDate, _id: { $lt: cursorId } },
      ],
    };
  }
  return {
    $or: [{ createdAt: { $lt: cursorDate } }, { createdAt: cursorDate, _id: { $lt: cursorId } }],
  };
}

function buildSortSpec(sort: ReminderSortOption): Record<string, 1 | -1> {
  if (sort === 'scheduledAt_asc') {
    return { scheduledAt: 1, _id: 1 };
  }
  if (sort === 'scheduledAt_desc') {
    return { scheduledAt: -1, _id: -1 };
  }
  return { createdAt: -1, _id: -1 };
}

export class ReminderRepository {
  async createReminder(input: {
    userId: mongoose.Types.ObjectId;
    taskId?: mongoose.Types.ObjectId | null;
    title?: string | null;
    scheduledAt: Date;
    timezone: string;
    anchorLocalDateTime: string;
    repeatRule: string;
    createIdempotencyKey?: string;
    createRequestHash?: string;
  }): Promise<PersistedReminder> {
    try {
      const doc = await ReminderModel.create({
        userId: input.userId,
        taskId: input.taskId ?? null,
        title: input.title ?? null,
        scheduledAt: input.scheduledAt,
        timezone: input.timezone,
        anchorLocalDateTime: input.anchorLocalDateTime,
        repeatRule: input.repeatRule,
        status: 'scheduled',
        lastTriggeredAt: null,
        cancelReason: null,
        lastErrorCode: null,
        lastErrorAt: null,
        version: 1,
        deletedAt: null,
        ...(input.createIdempotencyKey !== undefined
          ? {
              createIdempotencyKey: input.createIdempotencyKey,
              createRequestHash: input.createRequestHash,
            }
          : {}),
      });
      return doc.toObject() as unknown as PersistedReminder;
    } catch (err) {
      if (input.createIdempotencyKey !== undefined && isMongoDuplicateKeyError(err)) {
        throw new DuplicateReminderIdempotencyKeyError();
      }
      throw err;
    }
  }

  async findByIdempotencyKey(
    userId: mongoose.Types.ObjectId,
    createIdempotencyKey: string,
  ): Promise<PersistedReminderWithIdempotency | null> {
    return ReminderModel.findOne({ userId, createIdempotencyKey })
      .select('+createIdempotencyKey +createRequestHash')
      .lean<PersistedReminderWithIdempotency>()
      .exec();
  }

  async findActiveByIdForOwner(
    reminderId: mongoose.Types.ObjectId,
    userId: mongoose.Types.ObjectId,
  ): Promise<PersistedReminder | null> {
    return ReminderModel.findOne({ _id: reminderId, userId, deletedAt: null })
      .lean<PersistedReminder>()
      .exec();
  }

  async findByIdForOwner(
    reminderId: mongoose.Types.ObjectId,
    userId: mongoose.Types.ObjectId,
  ): Promise<PersistedReminder | null> {
    return ReminderModel.findOne({ _id: reminderId, userId }).lean<PersistedReminder>().exec();
  }

  async listActiveForOwner(input: {
    userId: mongoose.Types.ObjectId;
    filters: ReminderListFilters;
    sort: ReminderSortOption;
    limit: number;
    cursor?: ReminderCursorPosition | undefined;
  }): Promise<{ items: PersistedReminder[]; hasMore: boolean }> {
    const baseFilter: Record<string, unknown> = {
      userId: input.userId,
      deletedAt: null,
    };

    if (input.filters.taskId !== undefined) {
      baseFilter.taskId = input.filters.taskId;
    }
    if (input.filters.status !== undefined) {
      baseFilter.status = input.filters.status;
    }
    if (input.filters.from !== undefined || input.filters.to !== undefined) {
      const range: Record<string, Date> = {};
      if (input.filters.from !== undefined) {
        range.$gte = input.filters.from;
      }
      if (input.filters.to !== undefined) {
        range.$lte = input.filters.to;
      }
      baseFilter.scheduledAt = range;
    }

    const queryFilter =
      input.cursor !== undefined
        ? { $and: [baseFilter, buildCursorPredicate(input.sort, input.cursor)] }
        : baseFilter;

    const docs = await ReminderModel.find(queryFilter)
      .sort(buildSortSpec(input.sort))
      .limit(input.limit + 1)
      .lean<PersistedReminder[]>()
      .exec();

    const hasMore = docs.length > input.limit;
    const items = hasMore ? docs.slice(0, input.limit) : docs;
    return { items, hasMore };
  }

  async updateActiveWithVersion(input: {
    reminderId: mongoose.Types.ObjectId;
    userId: mongoose.Types.ObjectId;
    expectedVersion: number;
    patch: {
      title?: string | null;
      scheduledAt?: Date;
      timezone?: string;
      anchorLocalDateTime?: string;
      repeatRule?: string;
      status?: ReminderStatus;
      cancelReason?: ReminderCancelReason | null;
      lastErrorCode?: string | null;
      lastErrorAt?: Date | null;
    };
  }): Promise<PersistedReminder | null> {
    return ReminderModel.findOneAndUpdate(
      {
        _id: input.reminderId,
        userId: input.userId,
        deletedAt: null,
        version: input.expectedVersion,
      },
      {
        $set: input.patch,
        $inc: { version: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .lean<PersistedReminder>()
      .exec();
  }

  async advanceRecurringSchedule(input: {
    reminderId: mongoose.Types.ObjectId;
    expectedVersion: number;
    nextScheduledAt: Date;
    lastTriggeredAt: Date | null;
  }): Promise<PersistedReminder | null> {
    const updateSet: Record<string, unknown> = {
      scheduledAt: input.nextScheduledAt,
      lastErrorCode: null,
      lastErrorAt: null,
    };
    if (input.lastTriggeredAt !== null) {
      updateSet.lastTriggeredAt = input.lastTriggeredAt;
    }
    return ReminderModel.findOneAndUpdate(
      {
        _id: input.reminderId,
        deletedAt: null,
        status: 'scheduled',
        version: input.expectedVersion,
      },
      {
        $set: updateSet,
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedReminder>()
      .exec();
  }

  async markOneTimeSent(input: {
    reminderId: mongoose.Types.ObjectId;
    expectedVersion: number;
    sentAt: Date;
  }): Promise<PersistedReminder | null> {
    return ReminderModel.findOneAndUpdate(
      {
        _id: input.reminderId,
        deletedAt: null,
        status: 'scheduled',
        version: input.expectedVersion,
      },
      {
        $set: {
          status: 'sent',
          lastTriggeredAt: input.sentAt,
          lastErrorCode: null,
          lastErrorAt: null,
        },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedReminder>()
      .exec();
  }

  async markReminderFailed(input: {
    reminderId: mongoose.Types.ObjectId;
    expectedVersion: number;
    errorCode: string;
    failedAt: Date;
    setStatusFailed: boolean;
  }): Promise<PersistedReminder | null> {
    const setFields: Record<string, unknown> = {
      lastErrorCode: input.errorCode,
      lastErrorAt: input.failedAt,
    };
    if (input.setStatusFailed) {
      setFields.status = 'failed';
    }
    return ReminderModel.findOneAndUpdate(
      {
        _id: input.reminderId,
        deletedAt: null,
        version: input.expectedVersion,
      },
      { $set: setFields },
      { returnDocument: 'after' },
    )
      .lean<PersistedReminder>()
      .exec();
  }

  async markCancelledBySystem(input: {
    reminderId: mongoose.Types.ObjectId;
    reason: ReminderCancelReason;
  }): Promise<PersistedReminder | null> {
    return ReminderModel.findOneAndUpdate(
      {
        _id: input.reminderId,
        deletedAt: null,
        status: 'scheduled',
      },
      {
        $set: {
          status: 'cancelled',
          cancelReason: input.reason,
        },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedReminder>()
      .exec();
  }

  async softDeleteForOwner(input: {
    reminderId: mongoose.Types.ObjectId;
    userId: mongoose.Types.ObjectId;
    deletedAt: Date;
    expectedVersion?: number;
  }): Promise<PersistedReminder | null> {
    const filter: Record<string, unknown> = {
      _id: input.reminderId,
      userId: input.userId,
      deletedAt: null,
    };
    if (input.expectedVersion !== undefined) {
      filter.version = input.expectedVersion;
    }

    return ReminderModel.findOneAndUpdate(
      filter,
      {
        $set: {
          deletedAt: input.deletedAt,
          status: 'cancelled',
          cancelReason: 'user_cancelled',
        },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedReminder>()
      .exec();
  }

  async rearmFailedReminderForReplay(
    reminderId: mongoose.Types.ObjectId,
    userId: mongoose.Types.ObjectId,
    expectedVersion: number,
  ): Promise<PersistedReminder | null> {
    return ReminderModel.findOneAndUpdate(
      {
        _id: reminderId,
        userId,
        deletedAt: null,
        status: 'failed',
        version: expectedVersion,
      },
      {
        $set: {
          status: 'scheduled',
          lastErrorCode: null,
          lastErrorAt: null,
        },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedReminder>()
      .exec();
  }

  async findActiveScheduledBatch(limit = 50): Promise<PersistedReminder[]> {
    return ReminderModel.find({
      status: 'scheduled',
      deletedAt: null,
    })
      .sort({ scheduledAt: 1, _id: 1 })
      .limit(limit)
      .lean<PersistedReminder[]>()
      .exec();
  }

  async cancelActiveForTask(input: {
    userId: mongoose.Types.ObjectId;
    taskId: mongoose.Types.ObjectId;
    reason: ReminderCancelReason;
  }): Promise<number> {
    const res = await ReminderModel.updateMany(
      {
        userId: input.userId,
        taskId: input.taskId,
        deletedAt: null,
        status: 'scheduled',
      },
      {
        $set: {
          status: 'cancelled',
          cancelReason: input.reason,
        },
        $inc: { version: 1 },
      },
    ).exec();
    return res.modifiedCount ?? 0;
  }
}
