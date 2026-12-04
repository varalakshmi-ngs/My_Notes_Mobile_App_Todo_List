import type mongoose from 'mongoose';
import {
  ReminderOccurrenceModel,
  type DeliveryOutcome,
  type OccurrenceStatus,
  type OutboxState,
} from '../models/ReminderOccurrence.model.js';

export interface PersistedOccurrence {
  _id: mongoose.Types.ObjectId;
  reminderId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  taskId: mongoose.Types.ObjectId | null;
  reminderVersion: number;
  scheduledFor: Date;
  idempotencyKey: string;
  status: OccurrenceStatus;
  outboxState: OutboxState;
  attemptCount: number;
  maxAttempts: number;
  nextAttemptAt: Date | null;
  leaseOwner: string | null;
  leaseExpiresAt: Date | null;
  sentAt: Date | null;
  deliveryOutcome: DeliveryOutcome | null;
  deliveryMetadata: {
    channel: string;
    attemptedDevices: number;
    deliveredDevices: number;
    providerMessageIds?: string[];
  } | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface OccurrenceMetricsSnapshot {
  scheduledCount: number;
  retryWaitCount: number;
  processingCount: number;
  deadLetterCount: number;
  pendingOutboxCount: number;
  oldestDueAgeMs: number;
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  return (err as { code?: unknown }).code === 11000;
}

export function buildOccurrenceIdempotencyKey(
  reminderId: mongoose.Types.ObjectId | string,
  reminderVersion: number,
  scheduledFor: Date,
): string {
  return `${String(reminderId)}:${reminderVersion}:${scheduledFor.toISOString()}`;
}

export class ReminderOccurrenceRepository {
  async createIdempotent(input: {
    reminderId: mongoose.Types.ObjectId;
    userId: mongoose.Types.ObjectId;
    taskId: mongoose.Types.ObjectId | null;
    reminderVersion: number;
    scheduledFor: Date;
    maxAttempts: number;
  }): Promise<{ occurrence: PersistedOccurrence; created: boolean }> {
    const idempotencyKey = buildOccurrenceIdempotencyKey(
      input.reminderId,
      input.reminderVersion,
      input.scheduledFor,
    );

    try {
      const doc = await ReminderOccurrenceModel.create({
        reminderId: input.reminderId,
        userId: input.userId,
        taskId: input.taskId,
        reminderVersion: input.reminderVersion,
        scheduledFor: input.scheduledFor,
        idempotencyKey,
        status: 'scheduled',
        outboxState: 'pending',
        attemptCount: 0,
        maxAttempts: input.maxAttempts,
      });
      return {
        occurrence: doc.toObject() as unknown as PersistedOccurrence,
        created: true,
      };
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        const existing = await ReminderOccurrenceModel.findOne({ idempotencyKey })
          .lean<PersistedOccurrence>()
          .exec();
        if (existing !== null) {
          return { occurrence: existing, created: false };
        }
      }
      throw err;
    }
  }

  async markOutboxEnqueued(occurrenceId: mongoose.Types.ObjectId | string): Promise<void> {
    await ReminderOccurrenceModel.updateOne(
      { _id: occurrenceId, status: { $in: ['scheduled', 'retry_wait'] } },
      { $set: { outboxState: 'enqueued' } },
    ).exec();
  }

  async findLatestForReminder(
    reminderId: mongoose.Types.ObjectId,
    userId: mongoose.Types.ObjectId,
  ): Promise<PersistedOccurrence | null> {
    return ReminderOccurrenceModel.findOne({ reminderId, userId })
      .sort({ createdAt: -1, _id: -1 })
      .lean<PersistedOccurrence>()
      .exec();
  }

  async findForReminderVersion(
    reminderId: mongoose.Types.ObjectId,
    reminderVersion: number,
  ): Promise<PersistedOccurrence | null> {
    return ReminderOccurrenceModel.findOne({ reminderId, reminderVersion })
      .sort({ createdAt: -1, _id: -1 })
      .lean<PersistedOccurrence>()
      .exec();
  }

  async listPendingForReminder(
    reminderId: mongoose.Types.ObjectId,
  ): Promise<PersistedOccurrence[]> {
    return ReminderOccurrenceModel.find({
      reminderId,
      status: { $in: ['scheduled', 'retry_wait'] },
    })
      .lean<PersistedOccurrence[]>()
      .exec();
  }

  async listPendingForTask(
    userId: mongoose.Types.ObjectId,
    taskId: mongoose.Types.ObjectId,
  ): Promise<PersistedOccurrence[]> {
    return ReminderOccurrenceModel.find({
      userId,
      taskId,
      status: { $in: ['scheduled', 'retry_wait'] },
    })
      .lean<PersistedOccurrence[]>()
      .exec();
  }

  async cancelPendingForReminder(
    reminderId: mongoose.Types.ObjectId,
    cancelReason: string,
  ): Promise<number> {
    const res = await ReminderOccurrenceModel.updateMany(
      {
        reminderId,
        status: { $in: ['scheduled', 'retry_wait'] },
      },
      {
        $set: {
          status: 'cancelled',
          deliveryOutcome: 'cancelled',
          cancelReason,
          leaseOwner: null,
          leaseExpiresAt: null,
        },
      },
    ).exec();
    return res.modifiedCount ?? 0;
  }

  async cancelPendingForTask(
    userId: mongoose.Types.ObjectId,
    taskId: mongoose.Types.ObjectId,
    cancelReason: string,
  ): Promise<number> {
    const res = await ReminderOccurrenceModel.updateMany(
      {
        userId,
        taskId,
        status: { $in: ['scheduled', 'retry_wait'] },
      },
      {
        $set: {
          status: 'cancelled',
          deliveryOutcome: 'cancelled',
          cancelReason,
          leaseOwner: null,
          leaseExpiresAt: null,
        },
      },
    ).exec();
    return res.modifiedCount ?? 0;
  }

  async claimLease(input: {
    occurrenceId: mongoose.Types.ObjectId | string;
    workerId: string;
    now: Date;
    leaseDurationMs: number;
    claimWindowEnd: Date;
  }): Promise<PersistedOccurrence | null> {
    const leaseExpiresAt = new Date(input.now.getTime() + input.leaseDurationMs);
    return ReminderOccurrenceModel.findOneAndUpdate(
      {
        _id: input.occurrenceId,
        scheduledFor: { $lte: input.claimWindowEnd },
        $or: [
          { status: 'scheduled' },
          { status: 'retry_wait', nextAttemptAt: { $lte: input.now } },
          { status: 'processing', leaseExpiresAt: { $lte: input.now } },
        ],
      },
      {
        $set: {
          status: 'processing',
          leaseOwner: input.workerId,
          leaseExpiresAt,
        },
        $inc: { attemptCount: 1 },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedOccurrence>()
      .exec();
  }

  async markSent(input: {
    occurrenceId: mongoose.Types.ObjectId;
    workerId: string;
    sentAt: Date;
    deliveryOutcome: DeliveryOutcome;
    deliveryMetadata: {
      channel: string;
      attemptedDevices: number;
      deliveredDevices: number;
      providerMessageIds?: string[];
    };
  }): Promise<PersistedOccurrence | null> {
    return ReminderOccurrenceModel.findOneAndUpdate(
      {
        _id: input.occurrenceId,
        status: 'processing',
        leaseOwner: input.workerId,
      },
      {
        $set: {
          status: 'sent',
          sentAt: input.sentAt,
          deliveryOutcome: input.deliveryOutcome,
          deliveryMetadata: input.deliveryMetadata,
          leaseOwner: null,
          leaseExpiresAt: null,
          lastErrorCode: null,
          lastErrorMessage: null,
        },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedOccurrence>()
      .exec();
  }

  async markRetryWait(input: {
    occurrenceId: mongoose.Types.ObjectId;
    workerId: string;
    nextAttemptAt: Date;
    errorCode: string;
    errorMessage: string;
  }): Promise<PersistedOccurrence | null> {
    return ReminderOccurrenceModel.findOneAndUpdate(
      {
        _id: input.occurrenceId,
        status: 'processing',
        leaseOwner: input.workerId,
      },
      {
        $set: {
          status: 'retry_wait',
          nextAttemptAt: input.nextAttemptAt,
          lastErrorCode: input.errorCode,
          lastErrorMessage: input.errorMessage.slice(0, 256),
          leaseOwner: null,
          leaseExpiresAt: null,
        },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedOccurrence>()
      .exec();
  }

  async markDeadLetter(input: {
    occurrenceId: mongoose.Types.ObjectId;
    workerId: string;
    errorCode: string;
    errorMessage: string;
  }): Promise<PersistedOccurrence | null> {
    return ReminderOccurrenceModel.findOneAndUpdate(
      {
        _id: input.occurrenceId,
        status: 'processing',
        leaseOwner: input.workerId,
      },
      {
        $set: {
          status: 'dead_letter',
          deliveryOutcome: 'dead_letter',
          lastErrorCode: input.errorCode,
          lastErrorMessage: input.errorMessage.slice(0, 256),
          leaseOwner: null,
          leaseExpiresAt: null,
        },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedOccurrence>()
      .exec();
  }

  async markFencedCancelled(input: {
    occurrenceId: mongoose.Types.ObjectId;
    workerId: string;
    cancelReason: string;
  }): Promise<PersistedOccurrence | null> {
    return ReminderOccurrenceModel.findOneAndUpdate(
      {
        _id: input.occurrenceId,
        status: 'processing',
        leaseOwner: input.workerId,
      },
      {
        $set: {
          status: 'cancelled',
          deliveryOutcome: 'cancelled',
          cancelReason: input.cancelReason,
          leaseOwner: null,
          leaseExpiresAt: null,
        },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedOccurrence>()
      .exec();
  }

  async findExpiredProcessingLeases(now: Date, limit = 50): Promise<PersistedOccurrence[]> {
    return ReminderOccurrenceModel.find({
      status: 'processing',
      leaseExpiresAt: { $lte: now },
    })
      .sort({ leaseExpiresAt: 1 })
      .limit(limit)
      .lean<PersistedOccurrence[]>()
      .exec();
  }

  async reclaimExpiredLeaseToRetry(
    occ: PersistedOccurrence,
    now: Date,
  ): Promise<PersistedOccurrence | null> {
    return ReminderOccurrenceModel.findOneAndUpdate(
      {
        _id: occ._id,
        status: 'processing',
        leaseOwner: occ.leaseOwner,
        leaseExpiresAt: { $lte: now },
      },
      {
        $set: {
          status: 'retry_wait',
          nextAttemptAt: now,
          leaseOwner: null,
          leaseExpiresAt: null,
          lastErrorCode: 'LEASE_EXPIRED',
          lastErrorMessage: 'Worker lease expired before completion',
        },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedOccurrence>()
      .exec();
  }

  async reclaimExpiredLeaseToDeadLetter(
    occ: PersistedOccurrence,
    now: Date,
  ): Promise<PersistedOccurrence | null> {
    return ReminderOccurrenceModel.findOneAndUpdate(
      {
        _id: occ._id,
        status: 'processing',
        leaseOwner: occ.leaseOwner,
        leaseExpiresAt: { $lte: now },
      },
      {
        $set: {
          status: 'dead_letter',
          deliveryOutcome: 'dead_letter',
          leaseOwner: null,
          leaseExpiresAt: null,
          lastErrorCode: 'LEASE_EXHAUSTED',
          lastErrorMessage: 'Worker lease expired at maximum retry attempts',
        },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedOccurrence>()
      .exec();
  }

  async findPendingOutbox(limit = 50): Promise<PersistedOccurrence[]> {
    return ReminderOccurrenceModel.find({
      outboxState: 'pending',
      status: { $in: ['scheduled', 'retry_wait'] },
    })
      .sort({ scheduledFor: 1 })
      .limit(limit)
      .lean<PersistedOccurrence[]>()
      .exec();
  }

  async findDueOccurrences(now: Date, limit = 50): Promise<PersistedOccurrence[]> {
    return ReminderOccurrenceModel.find({
      $or: [
        { status: 'scheduled', scheduledFor: { $lte: now } },
        { status: 'retry_wait', nextAttemptAt: { $lte: now } },
      ],
    })
      .sort({ scheduledFor: 1 })
      .limit(limit)
      .lean<PersistedOccurrence[]>()
      .exec();
  }

  async replayDeadLetter(
    occurrenceId: mongoose.Types.ObjectId | string,
    now: Date,
  ): Promise<PersistedOccurrence | null> {
    return ReminderOccurrenceModel.findOneAndUpdate(
      {
        _id: occurrenceId,
        status: 'dead_letter',
      },
      {
        $set: {
          status: 'retry_wait',
          outboxState: 'pending',
          attemptCount: 0,
          nextAttemptAt: now,
          deliveryOutcome: null,
          lastErrorCode: null,
          lastErrorMessage: null,
          leaseOwner: null,
          leaseExpiresAt: null,
        },
      },
      { returnDocument: 'after' },
    )
      .lean<PersistedOccurrence>()
      .exec();
  }

  async pruneTerminalOlderThan(cutoff: Date): Promise<number> {
    const res = await ReminderOccurrenceModel.deleteMany({
      status: { $in: ['sent', 'cancelled', 'dead_letter'] },
      updatedAt: { $lt: cutoff },
    }).exec();
    return res.deletedCount ?? 0;
  }

  async getMetrics(now: Date): Promise<OccurrenceMetricsSnapshot> {
    const [
      scheduledCount,
      retryWaitCount,
      processingCount,
      deadLetterCount,
      pendingOutboxCount,
      oldestDue,
    ] = await Promise.all([
      ReminderOccurrenceModel.countDocuments({ status: 'scheduled' }).exec(),
      ReminderOccurrenceModel.countDocuments({ status: 'retry_wait' }).exec(),
      ReminderOccurrenceModel.countDocuments({ status: 'processing' }).exec(),
      ReminderOccurrenceModel.countDocuments({ status: 'dead_letter' }).exec(),
      ReminderOccurrenceModel.countDocuments({
        outboxState: 'pending',
        status: { $in: ['scheduled', 'retry_wait'] },
      }).exec(),
      ReminderOccurrenceModel.findOne({
        $or: [
          { status: 'scheduled', scheduledFor: { $lte: now } },
          { status: 'retry_wait', nextAttemptAt: { $lte: now } },
        ],
      })
        .sort({ scheduledFor: 1 })
        .select({ scheduledFor: 1 })
        .lean<{ scheduledFor: Date }>()
        .exec(),
    ]);

    const oldestDueAgeMs =
      oldestDue !== null ? Math.max(0, now.getTime() - oldestDue.scheduledFor.getTime()) : 0;

    return {
      scheduledCount,
      retryWaitCount,
      processingCount,
      deadLetterCount,
      pendingOutboxCount,
      oldestDueAgeMs,
    };
  }
}
