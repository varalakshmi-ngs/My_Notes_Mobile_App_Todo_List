import mongoose from 'mongoose';
import type { Logger } from 'pino';
import {
  toSafeTaskDto,
  type SafeTaskDto,
  type TaskPriority,
  type TaskStatus,
} from '../models/Task.model.js';
import {
  DuplicateIdempotencyKeyError,
  type TaskRepository,
  type PersistedTask,
  type TaskCursorPosition,
} from '../repositories/task.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { sha256Hex } from '../utils/crypto.js';
import type {
  CreateTaskBodyInput,
  ListTasksQueryInput,
  TaskSortOption,
  UpdateTaskBodyInput,
} from '../validators/task.validator.js';

export interface TaskListPageResult {
  items: SafeTaskDto[];
  page: {
    limit: number;
    hasMore: boolean;
    nextCursor: string | null;
    sort: TaskSortOption;
  };
  summary?: {
    total: number;
    byStatus: {
      pending: number;
      in_progress: number;
      completed: number;
    };
    overdueCount: number;
    overduePreview: SafeTaskDto[];
  };
}

interface EncodedCursorPayload {
  v: 1;
  sort: TaskSortOption;
  fh: string;
  sv: string | null;
  id: string;
}

function computeFilterHash(query: {
  status?: TaskStatus | undefined;
  priority?: TaskPriority | undefined;
  category?: string | undefined;
  overdue?: boolean | undefined;
  search?: string | undefined;
}): string {
  return sha256Hex(
    JSON.stringify({
      status: query.status ?? null,
      priority: query.priority ?? null,
      category: query.category ?? null,
      overdue: query.overdue ?? false,
      search: query.search ?? null,
    }),
  ).slice(0, 16);
}

function encodeCursor(task: PersistedTask, sort: TaskSortOption, filterHash: string): string {
  let sortValue: string | null;
  if (sort === 'createdAt_desc' || sort === 'createdAt_asc') {
    sortValue = task.createdAt.toISOString();
  } else {
    sortValue = task.dueDate !== null ? task.dueDate.toISOString() : null;
  }

  const payload: EncodedCursorPayload = {
    v: 1,
    sort,
    fh: filterHash,
    sv: sortValue,
    id: String(task._id),
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodeAndVerifyCursor(
  rawCursor: string,
  expectedSort: TaskSortOption,
  expectedFilterHash: string,
): TaskCursorPosition {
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
    !mongoose.Types.ObjectId.isValid(candidate.id)
  ) {
    throw new ApiError(400, 'Pagination cursor does not match query parameters', 'INVALID_CURSOR');
  }

  const sv = candidate.sv;
  if (sv !== null) {
    if (typeof sv !== 'string' || Number.isNaN(Date.parse(sv))) {
      throw new ApiError(400, 'Invalid pagination cursor timestamp', 'INVALID_CURSOR');
    }
  } else if (expectedSort === 'createdAt_desc' || expectedSort === 'createdAt_asc') {
    throw new ApiError(400, 'Invalid pagination cursor timestamp', 'INVALID_CURSOR');
  }

  return {
    sortValue: sv,
    id: candidate.id,
  };
}

function computeCreateRequestHash(input: CreateTaskBodyInput): string {
  return sha256Hex(
    JSON.stringify({
      title: input.title,
      description: input.description ?? null,
      category: input.category ?? null,
      priority: input.priority,
      dueDate:
        input.dueDate !== undefined && input.dueDate !== null ? input.dueDate.toISOString() : null,
    }),
  );
}

export interface TaskReminderLifecycleHook {
  cancelRemindersForTask(input: {
    userId: string;
    taskId: string;
    reason: 'task_completed' | 'task_deleted';
    requestId: string;
  }): Promise<number>;
}

export class TaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly logger: Logger,
    private readonly reminderHook?: TaskReminderLifecycleHook,
  ) {}

  async createTask(input: {
    userId: string;
    body: CreateTaskBodyInput;
    idempotencyKey?: string;
    requestId: string;
  }): Promise<{ task: SafeTaskDto; replayed: boolean }> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const idempotencyKey = input.idempotencyKey;
    const requestHash =
      idempotencyKey !== undefined ? computeCreateRequestHash(input.body) : undefined;

    try {
      const created = await this.tasks.createTask({
        userId: ownerId,
        title: input.body.title,
        description: input.body.description ?? null,
        category: input.body.category ?? null,
        priority: input.body.priority,
        dueDate: input.body.dueDate ?? null,
        ...(idempotencyKey !== undefined && requestHash !== undefined
          ? {
              createIdempotencyKey: idempotencyKey,
              createRequestHash: requestHash,
            }
          : {}),
      });

      this.logger.info(
        {
          event: 'task.created',
          userId: input.userId,
          taskId: String(created._id),
          requestId: input.requestId,
        },
        'task_event',
      );

      return { task: toSafeTaskDto(created), replayed: false };
    } catch (err) {
      if (err instanceof DuplicateIdempotencyKeyError && input.idempotencyKey !== undefined) {
        const existing = await this.tasks.findByIdempotencyKey(ownerId, input.idempotencyKey);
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
            'The task created by this Idempotency-Key has already been deleted',
            'IDEMPOTENCY_TARGET_DELETED',
          );
        }
        return { task: toSafeTaskDto(existing), replayed: true };
      }
      throw err;
    }
  }

  async listTasks(input: {
    userId: string;
    query: ListTasksQueryInput;
  }): Promise<TaskListPageResult> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const now = new Date();
    const overdueFilter =
      input.query.overdue === 'true' ? true : input.query.overdue === 'false' ? false : undefined;

    const filterHash = computeFilterHash({
      status: input.query.status,
      priority: input.query.priority,
      category: input.query.category,
      overdue: overdueFilter,
      search: input.query.search,
    });

    const decodedCursor =
      input.query.cursor !== undefined
        ? decodeAndVerifyCursor(input.query.cursor, input.query.sort, filterHash)
        : undefined;

    const pagePromise = this.tasks.listActiveForOwner({
      userId: ownerId,
      filters: {
        status: input.query.status,
        priority: input.query.priority,
        category: input.query.category,
        overdue: overdueFilter,
        search: input.query.search,
        now,
      },
      sort: input.query.sort,
      limit: input.query.limit,
      cursor: decodedCursor,
    });

    const summaryPromise =
      input.query.includeSummary === 'true'
        ? this.tasks.getDashboardSummaryForOwner(ownerId, now, 5)
        : Promise.resolve(undefined);

    const [pageData, summaryData] = await Promise.all([pagePromise, summaryPromise]);

    const lastItem = pageData.items[pageData.items.length - 1];
    const nextCursor =
      pageData.hasMore && lastItem !== undefined
        ? encodeCursor(lastItem, input.query.sort, filterHash)
        : null;

    return {
      items: pageData.items.map(toSafeTaskDto),
      page: {
        limit: input.query.limit,
        hasMore: pageData.hasMore,
        nextCursor,
        sort: input.query.sort,
      },
      ...(summaryData !== undefined
        ? {
            summary: {
              total: summaryData.total,
              byStatus: summaryData.byStatus,
              overdueCount: summaryData.overdueCount,
              overduePreview: summaryData.overduePreview.map(toSafeTaskDto),
            },
          }
        : {}),
    };
  }

  async getTaskById(input: { userId: string; taskId: string }): Promise<SafeTaskDto> {
    const task = await this.tasks.findActiveByIdForOwner(
      new mongoose.Types.ObjectId(input.taskId),
      new mongoose.Types.ObjectId(input.userId),
    );
    if (task === null) {
      throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND');
    }
    return toSafeTaskDto(task);
  }

  async updateTask(input: {
    userId: string;
    taskId: string;
    body: UpdateTaskBodyInput;
    requestId: string;
  }): Promise<SafeTaskDto> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const objectId = new mongoose.Types.ObjectId(input.taskId);

    const patch: {
      title?: string;
      description?: string | null;
      category?: string | null;
      priority?: TaskPriority;
      status?: 'pending' | 'in_progress';
      dueDate?: Date | null;
      completedAt?: Date | null;
    } = {};

    if (input.body.title !== undefined) {
      patch.title = input.body.title;
    }
    if (input.body.description !== undefined) {
      patch.description = input.body.description;
    }
    if (input.body.category !== undefined) {
      patch.category = input.body.category;
    }
    if (input.body.priority !== undefined) {
      patch.priority = input.body.priority;
    }
    if (input.body.dueDate !== undefined) {
      patch.dueDate = input.body.dueDate;
    }
    if (input.body.status !== undefined) {
      patch.status = input.body.status;
      // Reopening from completed clears completedAt consistently
      patch.completedAt = null;
    }

    const updated = await this.tasks.updateActiveWithVersion({
      taskId: objectId,
      userId: ownerId,
      expectedVersion: input.body.version,
      patch,
    });

    if (updated === null) {
      const current = await this.tasks.findActiveByIdForOwner(objectId, ownerId);
      if (current === null) {
        throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND');
      }
      throw new ApiError(409, 'Task has changed; reload and try again', 'VERSION_CONFLICT', [
        { field: 'version', message: `Current version is ${current.version}` },
      ]);
    }

    this.logger.info(
      {
        event: 'task.updated',
        userId: input.userId,
        taskId: String(updated._id),
        version: updated.version,
        requestId: input.requestId,
      },
      'task_event',
    );

    return toSafeTaskDto(updated);
  }

  async completeTask(input: {
    userId: string;
    taskId: string;
    expectedVersion: number;
    requestId: string;
  }): Promise<SafeTaskDto> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const objectId = new mongoose.Types.ObjectId(input.taskId);
    const now = new Date();

    const completed = await this.tasks.completeActiveWithVersion({
      taskId: objectId,
      userId: ownerId,
      expectedVersion: input.expectedVersion,
      completedAt: now,
    });

    if (completed !== null) {
      await this.reminderHook?.cancelRemindersForTask({
        userId: input.userId,
        taskId: String(completed._id),
        reason: 'task_completed',
        requestId: input.requestId,
      });
      this.logger.info(
        {
          event: 'task.completed',
          userId: input.userId,
          taskId: String(completed._id),
          version: completed.version,
          requestId: input.requestId,
        },
        'task_event',
      );
      return toSafeTaskDto(completed);
    }

    const current = await this.tasks.findActiveByIdForOwner(objectId, ownerId);
    if (current === null) {
      throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND');
    }

    // Same-version repeat completion returns the already completed task idempotently
    // and recovers any interrupted reminder cancellation cleanly
    if (current.status === 'completed' && current.version === input.expectedVersion) {
      await this.reminderHook?.cancelRemindersForTask({
        userId: input.userId,
        taskId: String(current._id),
        reason: 'task_completed',
        requestId: input.requestId,
      });
      return toSafeTaskDto(current);
    }

    throw new ApiError(409, 'Task has changed; reload and try again', 'VERSION_CONFLICT', [
      { field: 'version', message: `Current version is ${current.version}` },
    ]);
  }

  async deleteTask(input: {
    userId: string;
    taskId: string;
    expectedVersion?: number;
    requestId: string;
  }): Promise<void> {
    const ownerId = new mongoose.Types.ObjectId(input.userId);
    const objectId = new mongoose.Types.ObjectId(input.taskId);

    const deleted = await this.tasks.softDeleteForOwner({
      taskId: objectId,
      userId: ownerId,
      deletedAt: new Date(),
      ...(input.expectedVersion !== undefined ? { expectedVersion: input.expectedVersion } : {}),
    });

    if (deleted === null) {
      if (input.expectedVersion !== undefined) {
        const current = await this.tasks.findActiveByIdForOwner(objectId, ownerId);
        if (current !== null) {
          throw new ApiError(409, 'Task has changed; reload and try again', 'VERSION_CONFLICT', [
            { field: 'version', message: `Current version is ${current.version}` },
          ]);
        }
      }
      throw new ApiError(404, 'Task not found', 'TASK_NOT_FOUND');
    }

    await this.reminderHook?.cancelRemindersForTask({
      userId: input.userId,
      taskId: String(deleted._id),
      reason: 'task_deleted',
      requestId: input.requestId,
    });

    this.logger.info(
      {
        event: 'task.deleted',
        userId: input.userId,
        taskId: String(deleted._id),
        version: deleted.version,
        requestId: input.requestId,
      },
      'task_event',
    );
  }
}
