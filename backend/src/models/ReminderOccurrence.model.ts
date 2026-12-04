import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export const OCCURRENCE_STATUSES = [
  'scheduled',
  'processing',
  'retry_wait',
  'sent',
  'cancelled',
  'dead_letter',
] as const;
export type OccurrenceStatus = (typeof OCCURRENCE_STATUSES)[number];

export const OUTBOX_STATES = ['pending', 'enqueued'] as const;
export type OutboxState = (typeof OUTBOX_STATES)[number];

export const DELIVERY_OUTCOMES = [
  'push_sent',
  'capture_delivered',
  'no_active_devices',
  'push_disabled',
  'cancelled',
  'dead_letter',
] as const;
export type DeliveryOutcome = (typeof DELIVERY_OUTCOMES)[number];

const deliveryMetadataSchema = new Schema(
  {
    channel: { type: String, required: true },
    attemptedDevices: { type: Number, required: true, min: 0 },
    deliveredDevices: { type: Number, required: true, min: 0 },
    providerMessageIds: { type: [String], default: undefined },
  },
  { _id: false },
);

const reminderOccurrenceSchema = new Schema(
  {
    reminderId: {
      type: Schema.Types.ObjectId,
      ref: 'Reminder',
      required: true,
      immutable: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    taskId: {
      type: Schema.Types.ObjectId,
      ref: 'Task',
      default: null,
      immutable: true,
    },
    reminderVersion: {
      type: Number,
      required: true,
      min: 1,
    },
    scheduledFor: {
      type: Date,
      required: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
      maxlength: 128,
    },
    status: {
      type: String,
      enum: OCCURRENCE_STATUSES,
      required: true,
      default: 'scheduled',
    },
    outboxState: {
      type: String,
      enum: OUTBOX_STATES,
      required: true,
      default: 'pending',
    },
    attemptCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      required: true,
      default: 5,
      min: 1,
    },
    nextAttemptAt: {
      type: Date,
      default: null,
    },
    leaseOwner: {
      type: String,
      default: null,
      maxlength: 128,
    },
    leaseExpiresAt: {
      type: Date,
      default: null,
    },
    sentAt: {
      type: Date,
      default: null,
    },
    deliveryOutcome: {
      type: String,
      enum: DELIVERY_OUTCOMES,
      default: null,
    },
    deliveryMetadata: {
      type: deliveryMetadataSchema,
      default: null,
    },
    lastErrorCode: {
      type: String,
      default: null,
      maxlength: 64,
    },
    lastErrorMessage: {
      type: String,
      default: null,
      maxlength: 256,
    },
    cancelReason: {
      type: String,
      default: null,
      maxlength: 64,
    },
  },
  {
    timestamps: true,
    collection: 'reminder_occurrences',
  },
);

reminderOccurrenceSchema.index({ idempotencyKey: 1 }, { unique: true });
reminderOccurrenceSchema.index({ reminderId: 1, reminderVersion: 1 });
reminderOccurrenceSchema.index({ reminderId: 1, status: 1, scheduledFor: 1 });
reminderOccurrenceSchema.index({ reminderId: 1, createdAt: -1 });
reminderOccurrenceSchema.index({ status: 1, scheduledFor: 1 });
reminderOccurrenceSchema.index({ status: 1, nextAttemptAt: 1 });
reminderOccurrenceSchema.index({ status: 1, leaseExpiresAt: 1 });
reminderOccurrenceSchema.index({ outboxState: 1, status: 1, scheduledFor: 1 });

export type ReminderOccurrenceDocument = InferSchemaType<typeof reminderOccurrenceSchema> & {
  _id: mongoose.Types.ObjectId;
};

export interface SafeOccurrenceSummaryDto {
  id: string;
  status: OccurrenceStatus;
  reminderVersion: number;
  scheduledFor: string;
  attemptCount: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  sentAt: string | null;
  deliveryOutcome: DeliveryOutcome | null;
  lastErrorCode: string | null;
  cancelReason: string | null;
}

export function toSafeOccurrenceSummaryDto(occ: {
  _id: mongoose.Types.ObjectId;
  status: OccurrenceStatus;
  reminderVersion: number;
  scheduledFor: Date;
  attemptCount: number;
  maxAttempts: number;
  nextAttemptAt: Date | null;
  sentAt: Date | null;
  deliveryOutcome: DeliveryOutcome | null;
  lastErrorCode: string | null;
  cancelReason: string | null;
}): SafeOccurrenceSummaryDto {
  return {
    id: String(occ._id),
    status: occ.status,
    reminderVersion: occ.reminderVersion,
    scheduledFor: occ.scheduledFor.toISOString(),
    attemptCount: occ.attemptCount,
    maxAttempts: occ.maxAttempts,
    nextAttemptAt: occ.nextAttemptAt ? occ.nextAttemptAt.toISOString() : null,
    sentAt: occ.sentAt ? occ.sentAt.toISOString() : null,
    deliveryOutcome: occ.deliveryOutcome ?? null,
    lastErrorCode: occ.lastErrorCode ?? null,
    cancelReason: occ.cancelReason ?? null,
  };
}

export const ReminderOccurrenceModel = mongoose.model(
  'ReminderOccurrence',
  reminderOccurrenceSchema,
);
