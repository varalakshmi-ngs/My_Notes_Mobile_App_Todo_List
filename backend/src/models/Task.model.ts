import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export const TASK_PRIORITIES = ['low', 'medium', 'high'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = ['pending', 'in_progress', 'completed'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

const taskSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: null,
    },
    category: {
      type: String,
      trim: true,
      maxlength: 64,
      default: null,
    },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      required: true,
      default: 'medium',
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      required: true,
      default: 'pending',
    },
    dueDate: {
      type: Date,
      default: null,
    },
    completedAt: {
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
      maxlength: 128,
      select: false,
      default: undefined,
    },
    createRequestHash: {
      type: String,
      maxlength: 64,
      select: false,
      default: undefined,
    },
  },
  {
    collection: 'tasks',
    timestamps: true,
  },
);

// PDF p. 6 baseline indexes + deletedAt/tie-breaker alignment for active owner-scoped queries
taskSchema.index({ userId: 1, status: 1, dueDate: 1 });
taskSchema.index({ userId: 1, deletedAt: 1, status: 1, dueDate: 1 });
taskSchema.index({ userId: 1, createdAt: -1 });
taskSchema.index({ userId: 1, deletedAt: 1, createdAt: -1, _id: -1 });
taskSchema.index({ userId: 1, deletedAt: 1, dueDate: 1, _id: 1 });
taskSchema.index(
  { userId: 1, createIdempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { createIdempotencyKey: { $type: 'string' } },
  },
);

export type TaskDocumentShape = InferSchemaType<typeof taskSchema> & {
  _id: mongoose.Types.ObjectId;
};

export interface SafeTaskDto {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string | null;
  completedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export function toSafeTaskDto(task: {
  _id: mongoose.Types.ObjectId | string;
  title: string;
  description?: string | null;
  category?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate?: Date | null;
  completedAt?: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}): SafeTaskDto {
  return {
    id: String(task._id),
    title: task.title,
    description: task.description ?? null,
    category: task.category ?? null,
    priority: task.priority,
    status: task.status,
    dueDate:
      task.dueDate !== undefined && task.dueDate !== null ? task.dueDate.toISOString() : null,
    completedAt:
      task.completedAt !== undefined && task.completedAt !== null
        ? task.completedAt.toISOString()
        : null,
    version: task.version,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

export const TaskModel = mongoose.model('Task', taskSchema);
