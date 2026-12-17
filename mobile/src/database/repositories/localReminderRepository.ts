import type { Scalar, Transaction } from '@op-engineering/op-sqlite';
import type {
  CreateReminderPayload,
  ReminderCancelReason,
  ReminderDto,
  ReminderListQueryParams,
  ReminderStatus,
  UpdateReminderPayload,
} from '../../features/reminders/types/reminder.types';
import {
  generateLocalEntityId,
  generateOperationId,
} from '../../shared/security/idGenerator';
import { accountDatabaseManager } from '../accountDatabaseManager';
import { localOutboxRepository } from './localOutboxRepository';
import type { LocalSyncStatus } from './localTaskRepository';

export interface LocalReminderRecord extends ReminderDto {
  localId: string;
  serverId: string | null;
  taskLocalId: string | null;
  syncStatus: LocalSyncStatus;
}

function mapReminderRow(row: Record<string, unknown>): LocalReminderRecord {
  const serverId = typeof row.server_id === 'string' ? row.server_id : null;
  const localId = String(row.local_id);
  const taskServerId =
    typeof row.task_server_id === 'string' ? row.task_server_id : null;
  const taskLocalId =
    typeof row.task_local_id === 'string' ? row.task_local_id : null;

  return {
    id: serverId ?? localId,
    localId,
    serverId,
    taskLocalId,
    taskId: taskServerId ?? taskLocalId,
    title: typeof row.title === 'string' ? row.title : null,
    taskTitle: typeof row.notes === 'string' ? row.notes : null,
    scheduledAt: String(row.scheduled_at),
    timezone: String(row.timezone),
    anchorLocalDateTime: String(row.scheduled_at),
    repeatRule: String(row.repeat_rule),
    status: row.status as ReminderStatus,
    lastTriggeredAt:
      typeof row.last_triggered_at === 'string' ? row.last_triggered_at : null,
    cancelReason:
      typeof row.cancel_reason === 'string'
        ? (row.cancel_reason as ReminderCancelReason)
        : null,
    lastErrorCode: null,
    lastErrorAt: null,
    version: typeof row.server_version === 'number' ? row.server_version : 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    syncStatus: (row.sync_status as LocalSyncStatus) ?? 'synced',
  };
}

async function findReminderRow(
  txOrDb: { execute: (sql: string, params?: Scalar[]) => Promise<{ rows?: unknown[] }> },
  userId: string,
  idOrLocalId: string,
): Promise<LocalReminderRecord | null> {
  const res = await txOrDb.execute(
    `SELECT * FROM reminders
     WHERE owner_user_id = ? AND (local_id = ? OR server_id = ?)
     LIMIT 1;`,
    [userId, idOrLocalId, idOrLocalId],
  );
  const row = res.rows?.[0];
  return row ? mapReminderRow(row as Record<string, unknown>) : null;
}

export const localReminderRepository = {
  async listReminders(
    userId: string,
    params: ReminderListQueryParams = {},
  ): Promise<LocalReminderRecord[]> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const clauses: string[] = ['owner_user_id = ?', 'deleted_at IS NULL'];
    const args: Scalar[] = [userId];

    if (params.status !== undefined) {
      clauses.push('status = ?');
      args.push(params.status);
    }
    if (params.taskId !== undefined) {
      clauses.push('(task_server_id = ? OR task_local_id = ?)');
      args.push(params.taskId, params.taskId);
    }

    let orderBy = 'scheduled_at ASC, local_id ASC';
    if (params.sort === 'scheduledAt_desc') {
      orderBy = 'scheduled_at DESC, local_id DESC';
    } else if (params.sort === 'createdAt_desc') {
      orderBy = 'created_at DESC, local_id DESC';
    }

    const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
    args.push(limit);

    const res = await db.execute(
      `SELECT * FROM reminders WHERE ${clauses.join(' AND ')} ORDER BY ${orderBy} LIMIT ?;`,
      args,
    );
    return (res.rows ?? []).map((r) => mapReminderRow(r as Record<string, unknown>));
  },

  async getReminderById(
    userId: string,
    reminderId: string,
  ): Promise<LocalReminderRecord | null> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const row = await findReminderRow(db, userId, reminderId);
    return row;
  },

  async createReminderOffline(
    userId: string,
    payload: CreateReminderPayload,
    operationId: string = generateOperationId(),
  ): Promise<LocalReminderRecord> {
    const localId = generateLocalEntityId();
    const now = new Date().toISOString();

    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      let taskLocalId: string | null = null;
      let taskServerId: string | null = null;
      let dependsOnOperationId: string | null = null;

      if (typeof payload.taskId === 'string' && payload.taskId.length > 0) {
        const taskRes = await tx.execute(
          `SELECT local_id, server_id FROM tasks
           WHERE owner_user_id = ? AND (local_id = ? OR server_id = ?) LIMIT 1;`,
          [userId, payload.taskId, payload.taskId],
        );
        const taskRow = taskRes.rows?.[0] as
          | { local_id?: string; server_id?: string | null }
          | undefined;
        if (taskRow !== undefined) {
          taskLocalId = taskRow.local_id ?? payload.taskId;
          taskServerId = taskRow.server_id ?? null;
          if (taskServerId === null && taskLocalId !== null) {
            dependsOnOperationId =
              await localOutboxRepository.findLatestPendingOperationForEntity(
                tx,
                userId,
                taskLocalId,
              );
          }
        } else {
          taskServerId = payload.taskId;
        }
      }

      await tx.execute(
        `INSERT INTO reminders (
          local_id, server_id, owner_user_id, task_local_id, task_server_id,
          title, notes, scheduled_at, timezone, repeat_rule, status,
          last_triggered_at, next_trigger_at, cancel_reason, server_version,
          created_at, updated_at, deleted_at, sync_status
        ) VALUES (?, NULL, ?, ?, ?, ?, NULL, ?, ?, ?, 'scheduled', NULL, ?, NULL, 1, ?, ?, NULL, 'pending_sync');`,
        [
          localId,
          userId,
          taskLocalId,
          taskServerId,
          payload.title ?? 'Task reminder',
          payload.scheduledAt,
          payload.timezone,
          payload.repeatRule ?? 'NONE',
          payload.scheduledAt,
          now,
          now,
        ],
      );

      await localOutboxRepository.enqueueInTransaction(tx, {
        operationId,
        ownerUserId: userId,
        entityType: 'reminder',
        entityId: localId,
        operationType: 'create',
        payload: {
          ...payload,
          ...(taskLocalId !== null ? { taskLocalId } : {}),
        },
        baseVersion: null,
        dependsOnOperationId,
      });
    });

    const created = await this.getReminderById(userId, localId);
    if (created === null) {
      throw new Error('Failed to read newly created local reminder.');
    }
    return created;
  },

  async updateReminderOffline(
    userId: string,
    reminderId: string,
    payload: UpdateReminderPayload,
  ): Promise<LocalReminderRecord> {
    const operationId = generateOperationId();
    const now = new Date().toISOString();

    const updatedLocalId = await accountDatabaseManager.runSerializedWrite(
      userId,
      async (tx) => {
        const existing = await findReminderRow(tx, userId, reminderId);
        if (existing === null) {
          throw new Error('Reminder not found locally.');
        }

        await tx.execute(
          `UPDATE reminders
           SET title = ?, scheduled_at = ?, timezone = ?, repeat_rule = ?,
               updated_at = ?, sync_status = 'pending_sync'
           WHERE owner_user_id = ? AND local_id = ?;`,
          [
            payload.title !== undefined ? payload.title : existing.title,
            payload.scheduledAt ?? existing.scheduledAt,
            payload.timezone ?? existing.timezone,
            payload.repeatRule ?? existing.repeatRule,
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
          entityType: 'reminder',
          entityId: existing.localId,
          operationType: 'update',
          payload: { ...payload },
          baseVersion: existing.serverId !== null ? existing.version : null,
          dependsOnOperationId: dependsOn,
        });

        return existing.localId;
      },
    );

    const updated = await this.getReminderById(userId, updatedLocalId);
    if (updated === null) {
      throw new Error('Failed to read updated local reminder.');
    }
    return updated;
  },

  async deleteReminderOffline(userId: string, reminderId: string): Promise<void> {
    const operationId = generateOperationId();
    const now = new Date().toISOString();

    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      const existing = await findReminderRow(tx, userId, reminderId);
      if (existing === null) {
        return;
      }

      await tx.execute(
        `UPDATE reminders
         SET deleted_at = ?, status = 'cancelled', cancel_reason = 'user_cancelled',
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
        entityType: 'reminder',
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
    serverReminder: ReminderDto,
  ): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `UPDATE reminders
         SET server_id = ?, task_server_id = ?, server_version = ?,
             updated_at = ?, sync_status = 'synced'
         WHERE owner_user_id = ? AND local_id = ?;`,
        [
          serverReminder.id,
          serverReminder.taskId,
          serverReminder.version,
          serverReminder.updatedAt,
          userId,
          localId,
        ],
      );
    });
  },

  async upsertFromServer(
    userId: string,
    serverReminders: ReminderDto[],
  ): Promise<void> {
    if (serverReminders.length === 0) {
      return;
    }
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      for (const r of serverReminders) {
        await upsertSingleReminderInTx(tx, userId, r);
      }
    });
  },

  async markDeletedFromServer(
    userId: string,
    deletedServerIds: string[],
  ): Promise<void> {
    if (deletedServerIds.length === 0) {
      return;
    }
    const now = new Date().toISOString();
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      for (const serverId of deletedServerIds) {
        await tx.execute(
          `UPDATE reminders
           SET deleted_at = COALESCE(deleted_at, ?), status = 'cancelled',
               updated_at = ?, sync_status = 'synced'
           WHERE owner_user_id = ? AND server_id = ?;`,
          [now, now, userId, serverId],
        );
      }
    });
  },

  async getServerIdForLocalOrServerId(
    userId: string,
    idOrLocalId: string,
  ): Promise<{ localId: string; serverId: string | null; version: number } | null> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const row = await findReminderRow(db, userId, idOrLocalId);
    if (row === null) {
      return null;
    }
    return {
      localId: row.localId,
      serverId: row.serverId,
      version: row.version,
    };
  },

  async upsertNotificationSchedule(
    userId: string,
    entry: {
      id: string;
      reminderId: string;
      taskId: string | null;
      nativeNotificationId: string;
      triggerAtMs: number;
      status: string;
    },
  ): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `INSERT INTO notification_schedule (
          id, owner_user_id, reminder_id, task_id, native_notification_id,
          trigger_at_ms, status, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          native_notification_id = excluded.native_notification_id,
          trigger_at_ms = excluded.trigger_at_ms,
          status = excluded.status,
          updated_at = excluded.updated_at;`,
        [
          entry.id,
          userId,
          entry.reminderId,
          entry.taskId,
          entry.nativeNotificationId,
          entry.triggerAtMs,
          entry.status,
          new Date().toISOString(),
        ],
      );
    });
  },
};

async function upsertSingleReminderInTx(
  tx: Transaction,
  userId: string,
  r: ReminderDto,
): Promise<void> {
  const existingRes = await tx.execute(
    `SELECT local_id, sync_status FROM reminders WHERE owner_user_id = ? AND server_id = ? LIMIT 1;`,
    [userId, r.id],
  );
  const existing = existingRes.rows?.[0] as
    | { local_id?: string; sync_status?: string }
    | undefined;

  if (existing !== undefined && existing.local_id !== undefined) {
    if (existing.sync_status === 'pending_sync' || existing.sync_status === 'conflict') {
      return;
    }
    await tx.execute(
      `UPDATE reminders
       SET task_server_id = ?, title = ?, notes = ?, scheduled_at = ?,
           timezone = ?, repeat_rule = ?, status = ?, last_triggered_at = ?,
           cancel_reason = ?, server_version = ?, updated_at = ?,
           deleted_at = NULL, sync_status = 'synced'
       WHERE owner_user_id = ? AND local_id = ?;`,
      [
        r.taskId,
        r.title ?? r.taskTitle ?? 'Task reminder',
        r.taskTitle,
        r.scheduledAt,
        r.timezone,
        r.repeatRule,
        r.status,
        r.lastTriggeredAt,
        r.cancelReason,
        r.version,
        r.updatedAt,
        userId,
        existing.local_id,
      ],
    );
    return;
  }

  await tx.execute(
    `INSERT INTO reminders (
      local_id, server_id, owner_user_id, task_local_id, task_server_id,
      title, notes, scheduled_at, timezone, repeat_rule, status,
      last_triggered_at, next_trigger_at, cancel_reason, server_version,
      created_at, updated_at, deleted_at, sync_status
    ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'synced');`,
    [
      r.id,
      r.id,
      userId,
      r.taskId,
      r.title ?? r.taskTitle ?? 'Task reminder',
      r.taskTitle,
      r.scheduledAt,
      r.timezone,
      r.repeatRule,
      r.status,
      r.lastTriggeredAt,
      r.scheduledAt,
      r.cancelReason,
      r.version,
      r.createdAt,
      r.updatedAt,
    ],
  );
}
