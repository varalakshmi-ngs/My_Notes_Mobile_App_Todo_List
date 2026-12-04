import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export const REMINDER_STATUSES = ['scheduled', 'sent', 'cancelled', 'failed'] as const;
export type ReminderStatus = (typeof REMINDER_STATUSES)[number];

export const REMINDER_CANCEL_REASONS = [
  'user_cancelled',
  'task_completed',
  'task_deleted',
  'user_inactive',
] as const;
export type ReminderCancelReason = (typeof REMINDER_CANCEL_REASONS)[number];

const reminderSchema = new Schema(
  {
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
    title: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    scheduledAt: {
      type: Date,
      required: true,
    },
    timezone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 64,
    },
    anchorLocalDateTime: {
      type: String,
      required: true,
      trim: true,
      maxlength: 16,
    },
    repeatRule: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
      default: 'NONE',
    },
    status: {
      type: String,
      enum: REMINDER_STATUSES,
      required: true,
      default: 'scheduled',
    },
    lastTriggeredAt: {
      type: Date,
      default: null,
    },
    cancelReason: {
      type: String,
      enum: REMINDER_CANCEL_REASONS,
      default: null,
    },
    lastErrorCode: {
      type: String,
      default: null,
      maxlength: 64,
    },
    lastErrorAt: {
      type: Date,
      default: null,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    createIdempotencyKey: {
      type: String,
      select: false,
      maxlength: 128,
    },
    createRequestHash: {
      type: String,
      select: false,
      maxlength: 64,
    },
  },
  {
    timestamps: true,
    collection: 'reminders',
  },
);

// Backend PDF p. 6 baseline due-reminder index
reminderSchema.index({ status: 1, scheduledAt: 1 });
// Owner-scoped list, status filtering, upcoming dashboard preview, and cursor pagination
reminderSchema.index({ userId: 1, deletedAt: 1, status: 1, scheduledAt: 1, _id: 1 });
// Per-task reminder lookup and task completion/deletion auto-cancellation
reminderSchema.index({ userId: 1, taskId: 1, deletedAt: 1, status: 1 });
// Atomic per-user idempotency key for POST /api/v1/reminders
reminderSchema.index(
  { userId: 1, createIdempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { createIdempotencyKey: { $type: 'string' } },
  },
);

export type ReminderDocument = InferSchemaType<typeof reminderSchema> & {
  _id: mongoose.Types.ObjectId;
};

export interface SafeReminderDto {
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

export function toSafeReminderDto(
  reminder: {
    _id: mongoose.Types.ObjectId;
    taskId?: mongoose.Types.ObjectId | null;
    title?: string | null;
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
    createdAt: Date;
    updatedAt: Date;
  },
  taskTitle: string | null = null,
): SafeReminderDto {
  return {
    id: String(reminder._id),
    taskId: reminder.taskId ? String(reminder.taskId) : null,
    title: reminder.title ?? null,
    taskTitle,
    scheduledAt: reminder.scheduledAt.toISOString(),
    timezone: reminder.timezone,
    anchorLocalDateTime: reminder.anchorLocalDateTime,
    repeatRule: reminder.repeatRule,
    status: reminder.status,
    lastTriggeredAt: reminder.lastTriggeredAt ? reminder.lastTriggeredAt.toISOString() : null,
    cancelReason: reminder.cancelReason ?? null,
    lastErrorCode: reminder.lastErrorCode ?? null,
    lastErrorAt: reminder.lastErrorAt ? reminder.lastErrorAt.toISOString() : null,
    version: reminder.version,
    createdAt: reminder.createdAt.toISOString(),
    updatedAt: reminder.updatedAt.toISOString(),
  };
}

export const ReminderModel = mongoose.model('Reminder', reminderSchema);
