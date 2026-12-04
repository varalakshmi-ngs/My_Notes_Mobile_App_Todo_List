import mongoose from 'mongoose';
import { TaskModel, type TaskPriority, type TaskStatus } from '../models/Task.model.js';
import type { TaskSortOption } from '../validators/task.validator.js';

export class DuplicateIdempotencyKeyError extends Error {
  constructor() {
    super('Idempotency key already exists for this user');
    this.name = 'DuplicateIdempotencyKeyError';
  }
}

export interface PersistedTask {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  title: string;
  description: string | null;
  category: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: Date | null;
  completedAt: Date | null;
  version: number;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PersistedTaskWithIdempotency extends PersistedTask {
  createIdempotencyKey?: string;
  createRequestHash?: string;
}

export interface TaskListFilters {
  status?: TaskStatus | undefined;
  priority?: TaskPriority | undefined;
  category?: string | undefined;
  overdue?: boolean | undefined;
  search?: string | undefined;
  now: Date;
}

export interface TaskCursorPosition {
  sortValue: string | null;
  id: string;
}

export interface DashboardSummaryData {
  total: number;
  byStatus: {
    pending: number;
    in_progress: number;
    completed: number;
  };
  overdueCount: number;
  overduePreview: PersistedTask[];
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  return (err as { code?: unknown }).code === 11000;
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildOwnerActiveTaskFilter(
  userId: mongoose.Types.ObjectId,
  filters: TaskListFilters,
): Record<string, unknown> {
  const query: Record<string, unknown> = {
    userId,
    deletedAt: null,
  };

  if (filters.status !== undefined) {
    query.status = filters.status;
  }
  if (filters.priority !== undefined) {
    query.priority = filters.priority;
  }
  if (filters.category !== undefined) {
    query.category = filters.category;
  }
  if (filters.overdue === true) {
    if (filters.status === 'completed') {
      // Impossible combination: completed tasks are never overdue
      query._id = null;
    } else {
      if (filters.status === undefined) {
        query.status = { $ne: 'completed' };
      }
      query.dueDate = { $ne: null, $lt: filters.now };
    }
  }
  if (filters.search !== undefined && filters.search.length > 0) {
    query.title = { $regex: escapeRegExp(filters.search), $options: 'i' };
  }

  return query;
}

function buildCursorPredicate(
  sort: TaskSortOption,
  cursor: TaskCursorPosition,
): Record<string, unknown> {
  const cursorId = new mongoose.Types.ObjectId(cursor.id);

  if (sort === 'createdAt_desc') {
    const cursorDate = new Date(cursor.sortValue ?? '');
    return {
      $or: [{ createdAt: { $lt: cursorDate } }, { createdAt: cursorDate, _id: { $lt: cursorId } }],
    };
  }

  if (sort === 'createdAt_asc') {
    const cursorDate = new Date(cursor.sortValue ?? '');
    return {
      $or: [{ createdAt: { $gt: cursorDate } }, { createdAt: cursorDate, _id: { $gt: cursorId } }],
    };
  }

  if (sort === 'dueDate_asc') {
    // MongoDB BSON ascending sort places null before Date
    if (cursor.sortValue === null) {
      return {
        $or: [{ dueDate: null, _id: { $gt: cursorId } }, { dueDate: { $type: 'date' } }],
      };
    }
    const cursorDate = new Date(cursor.sortValue);
    return {
      $or: [{ dueDate: { $gt: cursorDate } }, { dueDate: cursorDate, _id: { $gt: cursorId } }],
    };
  }

  // dueDate_desc: MongoDB BSON descending sort places Date before null
  if (cursor.sortValue === null) {
    return {
      dueDate: null,
      _id: { $lt: cursorId },
    };
  }
  const cursorDate = new Date(cursor.sortValue);
  return {
    $or: [
      { dueDate: { $type: 'date', $lt: cursorDate } },
      { dueDate: cursorDate, _id: { $lt: cursorId } },
      { dueDate: null },
    ],
  };
}

function buildSortSpec(sort: TaskSortOption): Record<string, 1 | -1> {
  switch (sort) {
    case 'createdAt_asc':
      return { createdAt: 1, _id: 1 };
    case 'dueDate_asc':
      return { dueDate: 1, _id: 1 };
    case 'dueDate_desc':
      return { dueDate: -1, _id: -1 };
    case 'createdAt_desc':
    default:
      return { createdAt: -1, _id: -1 };
  }
}

export class TaskRepository {
  async createTask(input: {
    userId: mongoose.Types.ObjectId;
    title: string;
    description: string | null;
    category: string | null;
    priority: TaskPriority;
    dueDate: Date | null;
    createIdempotencyKey?: string;
    createRequestHash?: string;
  }): Promise<PersistedTask> {
    try {
      const created = await TaskModel.create({
        userId: input.userId,
        title: input.title,
        description: input.description,
        category: input.category,
        priority: input.priority,
        status: 'pending',
        dueDate: input.dueDate,
        completedAt: null,
        version: 1,
        deletedAt: null,
        ...(input.createIdempotencyKey !== undefined
          ? {
              createIdempotencyKey: input.createIdempotencyKey,
              createRequestHash: input.createRequestHash,
            }
          : {}),
      });

      return {
        _id: created._id,
        userId: created.userId,
        title: created.title,
        description: created.description ?? null,
        category: created.category ?? null,
        priority: created.priority,
        status: created.status,
        dueDate: created.dueDate ?? null,
        completedAt: created.completedAt ?? null,
        version: created.version,
        deletedAt: created.deletedAt ?? null,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      };
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        throw new DuplicateIdempotencyKeyError();
      }
      throw err;
    }
  }

  async findByIdempotencyKey(
    userId: mongoose.Types.ObjectId,
    idempotencyKey: string,
  ): Promise<PersistedTaskWithIdempotency | null> {
    return TaskModel.findOne({
      userId,
      createIdempotencyKey: idempotencyKey,
    })
      .select('+createIdempotencyKey +createRequestHash')
      .lean<PersistedTaskWithIdempotency | null>();
  }

  async findActiveByIdForOwner(
    taskId: mongoose.Types.ObjectId,
    userId: mongoose.Types.ObjectId,
  ): Promise<PersistedTask | null> {
    return TaskModel.findOne({
      _id: taskId,
      userId,
      deletedAt: null,
    }).lean<PersistedTask | null>();
  }

  async listActiveForOwner(input: {
    userId: mongoose.Types.ObjectId;
    filters: TaskListFilters;
    sort: TaskSortOption;
    limit: number;
    cursor?: TaskCursorPosition | undefined;
  }): Promise<{ items: PersistedTask[]; hasMore: boolean }> {
    const baseFilter = buildOwnerActiveTaskFilter(input.userId, input.filters);
    const fullFilter =
      input.cursor !== undefined
        ? { $and: [baseFilter, buildCursorPredicate(input.sort, input.cursor)] }
        : baseFilter;

    const docs = await TaskModel.find(fullFilter)
      .sort(buildSortSpec(input.sort))
      .limit(input.limit + 1)
      .lean<PersistedTask[]>();

    const hasMore = docs.length > input.limit;
    const items = hasMore ? docs.slice(0, input.limit) : docs;
    return { items, hasMore };
  }

  async getDashboardSummaryForOwner(
    userId: mongoose.Types.ObjectId,
    now: Date,
    previewLimit = 5,
  ): Promise<DashboardSummaryData> {
    interface FacetOutput {
      statusCounts: Array<{ _id: TaskStatus; count: number }>;
      overdueCount: Array<{ count: number }>;
      overduePreview: PersistedTask[];
    }

    const [facet] = await TaskModel.aggregate<FacetOutput>([
      { $match: { userId, deletedAt: null } },
      {
        $facet: {
          statusCounts: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          overdueCount: [
            {
              $match: {
                status: { $ne: 'completed' },
                dueDate: { $ne: null, $lt: now },
              },
            },
            { $count: 'count' },
          ],
          overduePreview: [
            {
              $match: {
                status: { $ne: 'completed' },
                dueDate: { $ne: null, $lt: now },
              },
            },
            { $sort: { dueDate: 1, _id: 1 } },
            { $limit: previewLimit },
          ],
        },
      },
    ]);

    const byStatus = {
      pending: 0,
      in_progress: 0,
      completed: 0,
    };

    if (facet !== undefined) {
      for (const row of facet.statusCounts) {
        if (row._id === 'pending' || row._id === 'in_progress' || row._id === 'completed') {
          byStatus[row._id] = row.count;
        }
      }
    }

    const total = byStatus.pending + byStatus.in_progress + byStatus.completed;
    const overdueCount = facet?.overdueCount[0]?.count ?? 0;
    const overduePreview = facet?.overduePreview ?? [];

    return {
      total,
      byStatus,
      overdueCount,
      overduePreview,
    };
  }

  async updateActiveWithVersion(input: {
    taskId: mongoose.Types.ObjectId;
    userId: mongoose.Types.ObjectId;
    expectedVersion: number;
    patch: {
      title?: string;
      description?: string | null;
      category?: string | null;
      priority?: TaskPriority;
      status?: 'pending' | 'in_progress';
      dueDate?: Date | null;
      completedAt?: Date | null;
    };
  }): Promise<PersistedTask | null> {
    return TaskModel.findOneAndUpdate(
      {
        _id: input.taskId,
        userId: input.userId,
        deletedAt: null,
        version: input.expectedVersion,
      },
      {
        $set: input.patch,
        $inc: { version: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    ).lean<PersistedTask | null>();
  }

  async completeActiveWithVersion(input: {
    taskId: mongoose.Types.ObjectId;
    userId: mongoose.Types.ObjectId;
    expectedVersion: number;
    completedAt: Date;
  }): Promise<PersistedTask | null> {
    return TaskModel.findOneAndUpdate(
      {
        _id: input.taskId,
        userId: input.userId,
        deletedAt: null,
        version: input.expectedVersion,
        status: { $ne: 'completed' },
      },
      {
        $set: {
          status: 'completed',
          completedAt: input.completedAt,
        },
        $inc: { version: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    ).lean<PersistedTask | null>();
  }

  async softDeleteForOwner(input: {
    taskId: mongoose.Types.ObjectId;
    userId: mongoose.Types.ObjectId;
    deletedAt: Date;
    expectedVersion?: number;
  }): Promise<PersistedTask | null> {
    return TaskModel.findOneAndUpdate(
      {
        _id: input.taskId,
        userId: input.userId,
        deletedAt: null,
        ...(input.expectedVersion !== undefined ? { version: input.expectedVersion } : {}),
      },
      {
        $set: { deletedAt: input.deletedAt },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    ).lean<PersistedTask | null>();
  }

  async findActiveTitlesByIdsForOwner(
    userId: mongoose.Types.ObjectId,
    taskIds: mongoose.Types.ObjectId[],
  ): Promise<Array<{ _id: mongoose.Types.ObjectId; title: string }>> {
    if (taskIds.length === 0) {
      return [];
    }
    return TaskModel.find({
      _id: { $in: taskIds },
      userId,
      deletedAt: null,
    })
      .select({ _id: 1, title: 1 })
      .lean<Array<{ _id: mongoose.Types.ObjectId; title: string }>>()
      .exec();
  }
}
