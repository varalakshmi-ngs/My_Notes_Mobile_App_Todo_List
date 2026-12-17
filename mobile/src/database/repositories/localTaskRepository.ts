import type { Scalar, Transaction } from '@op-engineering/op-sqlite';
import type {
  CreateTaskPayload,
  DashboardSummaryDto,
  TaskDto,
  TaskListQueryParams,
  TaskPriority,
  TaskStatus,
  UpdateTaskPayload,
} from '../../features/tasks/types/task.types';
import {
  generateLocalEntityId,
  generateOperationId,
} from '../../shared/security/idGenerator';
import { accountDatabaseManager } from '../accountDatabaseManager';
import { localOutboxRepository } from './localOutboxRepository';

export type LocalSyncStatus = 'synced' | 'pending_sync' | 'sync_failed' | 'conflict';

export interface LocalTaskRecord extends TaskDto {
  localId: string;
  serverId: string | null;
  syncStatus: LocalSyncStatus;
}

function escapeLikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function mapTaskRow(row: Record<string, unknown>): LocalTaskRecord {
  const serverId = typeof row.server_id === 'string' ? row.server_id : null;
  const localId = String(row.local_id);
  return {
    id: serverId ?? localId,
    localId,
    serverId,
    title: String(row.title),
    description: typeof row.description === 'string' ? row.description : null,
    category: typeof row.category === 'string' ? row.category : null,
    priority: row.priority as TaskPriority,
    status: row.status as TaskStatus,
    dueDate: typeof row.due_at === 'string' ? row.due_at : null,
    completedAt: typeof row.completed_at === 'string' ? row.completed_at : null,
    version: typeof row.server_version === 'number' ? row.server_version : 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    syncStatus: (row.sync_status as LocalSyncStatus) ?? 'synced',
  };
}

async function findTaskRow(
  txOrDb: { execute: (sql: string, params?: Scalar[]) => Promise<{ rows?: unknown[] }> },
  userId: string,
  idOrLocalId: string,
): Promise<LocalTaskRecord | null> {
  const res = await txOrDb.execute(
    `SELECT * FROM tasks
     WHERE owner_user_id = ? AND (local_id = ? OR server_id = ?)
     LIMIT 1;`,
    [userId, idOrLocalId, idOrLocalId],
  );
  const row = res.rows?.[0];
  return row ? mapTaskRow(row as Record<string, unknown>) : null;
}

export const localTaskRepository = {
  async listTasks(
    userId: string,
    params: TaskListQueryParams = {},
  ): Promise<LocalTaskRecord[]> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const clauses: string[] = ['owner_user_id = ?', 'deleted_at IS NULL'];
    const args: Scalar[] = [userId];

    if (params.status !== undefined) {
      clauses.push('status = ?');
      args.push(params.status);
    }
    if (params.priority !== undefined) {
      clauses.push('priority = ?');
      args.push(params.priority);
    }
    if (params.category !== undefined && params.category.trim().length > 0) {
      clauses.push('LOWER(category) = LOWER(?)');
      args.push(params.category.trim());
    }
    if (params.overdue === true) {
      clauses.push("status != 'completed' AND due_at IS NOT NULL AND due_at < ?");
      args.push(new Date().toISOString());
    }
    if (params.search !== undefined && params.search.trim().length > 0) {
      const escaped = escapeLikePattern(params.search.trim());
      clauses.push("(title LIKE ? ESCAPE '\\' OR COALESCE(description, '') LIKE ? ESCAPE '\\')");
      const pattern = `%${escaped}%`;
      args.push(pattern, pattern);
    }

    let orderBy = 'created_at DESC, local_id DESC';
    switch (params.sort) {
      case 'createdAt_asc':
        orderBy = 'created_at ASC, local_id ASC';
        break;
      case 'dueDate_asc':
        orderBy = 'CASE WHEN due_at IS NULL THEN 1 ELSE 0 END ASC, due_at ASC, local_id ASC';
        break;
      case 'dueDate_desc':
        orderBy = 'CASE WHEN due_at IS NULL THEN 1 ELSE 0 END ASC, due_at DESC, local_id DESC';
        break;
      default:
        orderBy = 'created_at DESC, local_id DESC';
    }

    const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
    args.push(limit);

    const res = await db.execute(
      `SELECT * FROM tasks WHERE ${clauses.join(' AND ')} ORDER BY ${orderBy} LIMIT ?;`,
      args,
    );
    return (res.rows ?? []).map((r) => mapTaskRow(r as Record<string, unknown>));
  },

  async getTaskById(userId: string, taskId: string): Promise<LocalTaskRecord | null> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const task = await findTaskRow(db, userId, taskId);
    if (task === null) {
      return null;
    }
    const deletedCheck = await db.execute(
      `SELECT deleted_at FROM tasks WHERE owner_user_id = ? AND local_id = ? LIMIT 1;`,
      [userId, task.localId],
    );
    const row = deletedCheck.rows?.[0] as { deleted_at?: unknown } | undefined;
    if (row?.deleted_at !== null && row?.deleted_at !== undefined) {
      return null;
    }
    return task;
  },

  async getDashboardSummary(userId: string): Promise<DashboardSummaryDto> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const statusRes = await db.execute(
      `SELECT status, COUNT(*) as cnt FROM tasks
       WHERE owner_user_id = ? AND deleted_at IS NULL
       GROUP BY status;`,
      [userId],
    );
    const byStatus = { pending: 0, in_progress: 0, completed: 0 };
    for (const row of statusRes.rows ?? []) {
      const s = row.status as TaskStatus;
      const cnt = typeof row.cnt === 'number' ? row.cnt : Number(row.cnt ?? 0);
      if (s in byStatus) {
        byStatus[s] = cnt;
      }
    }
    const total = byStatus.pending + byStatus.in_progress + byStatus.completed;
    const nowIso = new Date().toISOString();
    const overdueRes = await db.execute(
      `SELECT * FROM tasks
       WHERE owner_user_id = ? AND deleted_at IS NULL
         AND status != 'completed' AND due_at IS NOT NULL AND due_at < ?
       ORDER BY due_at ASC LIMIT 5;`,
      [userId, nowIso],
    );
    const overdueCountRes = await db.execute(
      `SELECT COUNT(*) as cnt FROM tasks
       WHERE owner_user_id = ? AND deleted_at IS NULL
         AND status != 'completed' AND due_at IS NOT NULL AND due_at < ?;`,
      [userId, nowIso],
    );
    const overdueCount = Number(
      (overdueCountRes.rows?.[0] as { cnt?: number } | undefined)?.cnt ?? 0,
    );

    return {
      total,
      byStatus,
      overdueCount,
      overduePreview: (overdueRes.rows ?? []).map((r) =>
        mapTaskRow(r as Record<string, unknown>),
      ),
    };
  },

  async createTaskOffline(
    userId: string,
    payload: CreateTaskPayload,
    operationId: string = generateOperationId(),
  ): Promise<LocalTaskRecord> {
    const localId = generateLocalEntityId();
    const now = new Date().toISOString();

    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `INSERT INTO tasks (
          local_id, server_id, owner_user_id, title, description, category,
          priority, status, due_at, completed_at, created_at, updated_at,
          deleted_at, server_version, sync_status
        ) VALUES (?, NULL, ?, ?, ?, ?, ?, 'pending', ?, NULL, ?, ?, NULL, 1, 'pending_sync');`,
        [
          localId,
          userId,
          payload.title.trim(),
          payload.description ?? null,
          payload.category ?? null,
          payload.priority ?? 'medium',
          payload.dueDate ?? null,
          now,
          now,
        ],
      );

      await localOutboxRepository.enqueueInTransaction(tx, {
        operationId,
        ownerUserId: userId,
        entityType: 'task',
        entityId: localId,
        operationType: 'create',
        payload: { ...payload },
        baseVersion: null,
      });
    });

    const created = await this.getTaskById(userId, localId);
    if (created === null) {
      throw new Error('Failed to read newly created local task.');
    }
    return created;
  },

  async updateTaskOffline(
    userId: string,
    taskId: string,
    payload: UpdateTaskPayload,
  ): Promise<LocalTaskRecord> {
    const operationId = generateOperationId();
    const now = new Date().toISOString();

    const updatedLocalId = await accountDatabaseManager.runSerializedWrite(
      userId,
      async (tx) => {
        const existing = await findTaskRow(tx, userId, taskId);
        if (existing === null) {
          throw new Error('Task not found locally.');
        }

        const nextStatus = payload.status ?? existing.status;
        const nextCompletedAt =
          nextStatus === 'completed'
            ? existing.completedAt ?? now
            : payload.status !== undefined
              ? null
              : existing.completedAt;

        await tx.execute(
          `UPDATE tasks
           SET title = ?, description = ?, category = ?, priority = ?,
               status = ?, due_at = ?, completed_at = ?, updated_at = ?,
               sync_status = 'pending_sync'
           WHERE owner_user_id = ? AND local_id = ?;`,
          [
            payload.title !== undefined ? payload.title.trim() : existing.title,
            payload.description !== undefined
              ? payload.description
              : existing.description,
            payload.category !== undefined ? payload.category : existing.category,
            payload.priority ?? existing.priority,
            nextStatus,
            payload.dueDate !== undefined ? payload.dueDate : existing.dueDate,
            nextCompletedAt,
            now,
            userId,
            existing.localId,
          ],
        );

        const dependsOn =
          await localOutboxRepository.findLatestPendingOperationForEntity(
            tx,
            userId,
            existing.localId,
          );

        await localOutboxRepository.enqueueInTransaction(tx, {
          operationId,
          ownerUserId: userId,
          entityType: 'task',
          entityId: existing.localId,
          operationType: 'update',
          payload: { ...payload },
          baseVersion: existing.serverId !== null ? existing.version : null,
          dependsOnOperationId: dependsOn,
        });

        return existing.localId;
      },
    );

    const updated = await this.getTaskById(userId, updatedLocalId);
    if (updated === null) {
      throw new Error('Failed to read updated local task.');
    }
    return updated;
  },

  async completeTaskOffline(
    userId: string,
    taskId: string,
  ): Promise<LocalTaskRecord> {
    const operationId = generateOperationId();
    const now = new Date().toISOString();

    const updatedLocalId = await accountDatabaseManager.runSerializedWrite(
      userId,
      async (tx) => {
        const existing = await findTaskRow(tx, userId, taskId);
        if (existing === null) {
          throw new Error('Task not found locally.');
        }

        await tx.execute(
          `UPDATE tasks
           SET status = 'completed', completed_at = COALESCE(completed_at, ?),
               updated_at = ?, sync_status = 'pending_sync'
           WHERE owner_user_id = ? AND local_id = ?;`,
          [now, now, userId, existing.localId],
        );

        const dependsOn =
          await localOutboxRepository.findLatestPendingOperationForEntity(
            tx,
            userId,
            existing.localId,
          );

        await localOutboxRepository.enqueueInTransaction(tx, {
          operationId,
          ownerUserId: userId,
          entityType: 'task',
          entityId: existing.localId,
          operationType: 'complete',
          payload: {},
          baseVersion: existing.serverId !== null ? existing.version : null,
          dependsOnOperationId: dependsOn,
        });

        return existing.localId;
      },
    );

    const updated = await this.getTaskById(userId, updatedLocalId);
    if (updated === null) {
      throw new Error('Failed to read completed local task.');
    }
    return updated;
  },

  async deleteTaskOffline(userId: string, taskId: string): Promise<void> {
    const operationId = generateOperationId();
    const now = new Date().toISOString();

    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      const existing = await findTaskRow(tx, userId, taskId);
      if (existing === null) {
        return;
      }

      await tx.execute(
        `UPDATE tasks
         SET deleted_at = ?, updated_at = ?, sync_status = 'pending_sync'
         WHERE owner_user_id = ? AND local_id = ?;`,
        [now, now, userId, existing.localId],
      );

      // Cancel local reminders linked to this task
      await tx.execute(
        `UPDATE reminders
         SET status = 'cancelled', cancel_reason = 'task_deleted', updated_at = ?
         WHERE owner_user_id = ? AND (task_local_id = ? OR task_server_id = ?) AND status = 'scheduled';`,
        [now, userId, existing.localId, existing.serverId ?? ''],
      );

      const dependsOn =
        await localOutboxRepository.findLatestPendingOperationForEntity(
          tx,
          userId,
          existing.localId,
        );

      await localOutboxRepository.enqueueInTransaction(tx, {
        operationId,
        ownerUserId: userId,
        entityType: 'task',
        entityId: existing.localId,
        operationType: 'delete',
        payload: {},
        baseVersion: existing.serverId !== null ? existing.version : null,
        dependsOnOperationId: dependsOn,
      });
    });
  },

  async resolveServerIdentity(
    userId: string,
    localId: string,
    serverTask: TaskDto,
  ): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `UPDATE tasks
         SET server_id = ?, server_version = ?, updated_at = ?, sync_status = 'synced'
         WHERE owner_user_id = ? AND local_id = ?;`,
        [
          serverTask.id,
          serverTask.version,
          serverTask.updatedAt,
          userId,
          localId,
        ],
      );
      await tx.execute(
        `UPDATE reminders
         SET task_server_id = ?
         WHERE owner_user_id = ? AND task_local_id = ?;`,
        [serverTask.id, userId, localId],
      );
    });
  },

  async upsertFromServer(userId: string, serverTasks: TaskDto[]): Promise<void> {
    if (serverTasks.length === 0) {
      return;
    }
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      for (const t of serverTasks) {
        await upsertSingleTaskInTx(tx, userId, t);
      }
    });
  },

  async markDeletedFromServer(userId: string, deletedServerIds: string[]): Promise<void> {
    if (deletedServerIds.length === 0) {
      return;
    }
    const now = new Date().toISOString();
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      for (const serverId of deletedServerIds) {
        // Do not overwrite if there is an active local pending sync unless server deleted it
        await tx.execute(
          `UPDATE tasks
           SET deleted_at = COALESCE(deleted_at, ?), updated_at = ?, sync_status = 'synced'
           WHERE owner_user_id = ? AND server_id = ?;`,
          [now, now, userId, serverId],
        );
      }
    });
  },

  async markSyncStatus(
    userId: string,
    localId: string,
    syncStatus: LocalSyncStatus,
  ): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `UPDATE tasks SET sync_status = ? WHERE owner_user_id = ? AND local_id = ?;`,
        [syncStatus, userId, localId],
      );
    });
  },

  async getServerIdForLocalOrServerId(
    userId: string,
    idOrLocalId: string,
  ): Promise<{ localId: string; serverId: string | null; version: number } | null> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const row = await findTaskRow(db, userId, idOrLocalId);
    if (row === null) {
      return null;
    }
    return {
      localId: row.localId,
      serverId: row.serverId,
      version: row.version,
    };
  },
};

async function upsertSingleTaskInTx(
  tx: Transaction,
  userId: string,
  t: TaskDto,
): Promise<void> {
  const existingRes = await tx.execute(
    `SELECT local_id, sync_status FROM tasks WHERE owner_user_id = ? AND server_id = ? LIMIT 1;`,
    [userId, t.id],
  );
  const existing = existingRes.rows?.[0] as
    | { local_id?: string; sync_status?: string }
    | undefined;

  if (existing !== undefined && existing.local_id !== undefined) {
    // Preserve unsynced local edits until outbox resolves conflict
    if (existing.sync_status === 'pending_sync' || existing.sync_status === 'conflict') {
      return;
    }
    await tx.execute(
      `UPDATE tasks
       SET title = ?, description = ?, category = ?, priority = ?, status = ?,
           due_at = ?, completed_at = ?, updated_at = ?, deleted_at = NULL,
           server_version = ?, sync_status = 'synced'
       WHERE owner_user_id = ? AND local_id = ?;`,
      [
        t.title,
        t.description,
        t.category,
        t.priority,
        t.status,
        t.dueDate,
        t.completedAt,
        t.updatedAt,
        t.version,
        userId,
        existing.local_id,
      ],
    );
    return;
  }

  await tx.execute(
    `INSERT INTO tasks (
      local_id, server_id, owner_user_id, title, description, category,
      priority, status, due_at, completed_at, created_at, updated_at,
      deleted_at, server_version, sync_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 'synced');`,
    [
      t.id,
      t.id,
      userId,
      t.title,
      t.description,
      t.category,
      t.priority,
      t.status,
      t.dueDate,
      t.completedAt,
      t.createdAt,
      t.updatedAt,
      t.version,
    ],
  );
}
