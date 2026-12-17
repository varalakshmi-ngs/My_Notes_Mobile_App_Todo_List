import type { Transaction } from '@op-engineering/op-sqlite';
import { accountDatabaseManager } from '../accountDatabaseManager';

export type OutboxEntityType = 'task' | 'reminder';
export type OutboxOperationType = 'create' | 'update' | 'complete' | 'delete';
export type OutboxStatus = 'pending' | 'in_flight' | 'failed_permanent';

export interface OutboxRecord {
  operationId: string;
  ownerUserId: string;
  entityType: OutboxEntityType;
  entityId: string;
  operationType: OutboxOperationType;
  payload: string;
  baseVersion: number | null;
  status: OutboxStatus;
  attemptCount: number;
  nextRetryAt: string | null;
  createdAt: string;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  dependsOnOperationId: string | null;
}

function mapOutboxRow(row: Record<string, unknown>): OutboxRecord {
  return {
    operationId: String(row.operation_id),
    ownerUserId: String(row.owner_user_id),
    entityType: row.entity_type as OutboxEntityType,
    entityId: String(row.entity_id),
    operationType: row.operation_type as OutboxOperationType,
    payload: String(row.payload),
    baseVersion: typeof row.base_version === 'number' ? row.base_version : null,
    status: row.status as OutboxStatus,
    attemptCount: typeof row.attempt_count === 'number' ? row.attempt_count : 0,
    nextRetryAt: typeof row.next_retry_at === 'string' ? row.next_retry_at : null,
    createdAt: String(row.created_at),
    lastErrorCode: typeof row.last_error_code === 'string' ? row.last_error_code : null,
    lastErrorMessage:
      typeof row.last_error_message === 'string' ? row.last_error_message : null,
    dependsOnOperationId:
      typeof row.depends_on_operation_id === 'string'
        ? row.depends_on_operation_id
        : null,
  };
}

export const localOutboxRepository = {
  async enqueueInTransaction(
    tx: Transaction,
    record: {
      operationId: string;
      ownerUserId: string;
      entityType: OutboxEntityType;
      entityId: string;
      operationType: OutboxOperationType;
      payload: Record<string, unknown>;
      baseVersion: number | null;
      dependsOnOperationId?: string | null;
    },
  ): Promise<void> {
    const now = new Date().toISOString();
    await tx.execute(
      `INSERT INTO sync_outbox (
        operation_id, owner_user_id, entity_type, entity_id, operation_type,
        payload, base_version, status, attempt_count, next_retry_at,
        created_at, last_error_code, last_error_message, depends_on_operation_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, ?, NULL, NULL, ?);`,
      [
        record.operationId,
        record.ownerUserId,
        record.entityType,
        record.entityId,
        record.operationType,
        JSON.stringify(record.payload),
        record.baseVersion,
        now,
        record.dependsOnOperationId ?? null,
      ],
    );
  },

  async findLatestPendingOperationForEntity(
    tx: Transaction,
    userId: string,
    entityId: string,
  ): Promise<string | null> {
    const res = await tx.execute(
      `SELECT operation_id FROM sync_outbox
       WHERE owner_user_id = ? AND entity_id = ? AND status IN ('pending', 'in_flight')
       ORDER BY created_at DESC LIMIT 1;`,
      [userId, entityId],
    );
    const row = res.rows?.[0];
    return row && typeof row.operation_id === 'string' ? row.operation_id : null;
  },

  async getEligiblePendingOperations(
    userId: string,
    limit = 20,
  ): Promise<OutboxRecord[]> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const nowIso = new Date().toISOString();
    const res = await db.execute(
      `SELECT * FROM sync_outbox
       WHERE owner_user_id = ?
         AND status = 'pending'
         AND (next_retry_at IS NULL OR next_retry_at <= ?)
         AND (
           depends_on_operation_id IS NULL
           OR NOT EXISTS (
             SELECT 1 FROM sync_outbox dep
             WHERE dep.operation_id = sync_outbox.depends_on_operation_id
               AND dep.owner_user_id = ?
           )
         )
       ORDER BY created_at ASC
       LIMIT ?;`,
      [userId, nowIso, userId, limit],
    );
    return (res.rows ?? []).map((r) => mapOutboxRow(r as Record<string, unknown>));
  },

  async resetStaleInFlight(userId: string): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `UPDATE sync_outbox SET status = 'pending'
         WHERE owner_user_id = ? AND status = 'in_flight';`,
        [userId],
      );
    });
  },

  async markInFlight(userId: string, operationId: string): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `UPDATE sync_outbox SET status = 'in_flight'
         WHERE owner_user_id = ? AND operation_id = ?;`,
        [userId, operationId],
      );
    });
  },

  async markCompleted(userId: string, operationId: string): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `DELETE FROM sync_outbox WHERE owner_user_id = ? AND operation_id = ?;`,
        [userId, operationId],
      );
    });
  },

  async scheduleRetry(
    userId: string,
    operationId: string,
    attemptCount: number,
    nextRetryAt: string,
    errorCode: string,
    errorMessage: string,
  ): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `UPDATE sync_outbox
         SET status = 'pending',
             attempt_count = ?,
             next_retry_at = ?,
             last_error_code = ?,
             last_error_message = ?
         WHERE owner_user_id = ? AND operation_id = ?;`,
        [attemptCount, nextRetryAt, errorCode, errorMessage, userId, operationId],
      );
    });
  },

  async markPermanentFailure(
    userId: string,
    operationId: string,
    errorCode: string,
    errorMessage: string,
  ): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `UPDATE sync_outbox
         SET status = 'failed_permanent',
             last_error_code = ?,
             last_error_message = ?
         WHERE owner_user_id = ? AND operation_id = ?;`,
        [errorCode, errorMessage, userId, operationId],
      );
    });
  },

  async getCounts(userId: string): Promise<{ pending: number; failedPermanent: number }> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const res = await db.execute(
      `SELECT status, COUNT(*) as cnt FROM sync_outbox
       WHERE owner_user_id = ? GROUP BY status;`,
      [userId],
    );
    let pending = 0;
    let failedPermanent = 0;
    for (const row of res.rows ?? []) {
      const cnt = typeof row.cnt === 'number' ? row.cnt : Number(row.cnt ?? 0);
      if (row.status === 'failed_permanent') {
        failedPermanent += cnt;
      } else {
        pending += cnt;
      }
    }
    return { pending, failedPermanent };
  },

  async listPermanentFailures(userId: string): Promise<OutboxRecord[]> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const res = await db.execute(
      `SELECT * FROM sync_outbox
       WHERE owner_user_id = ? AND status = 'failed_permanent'
       ORDER BY created_at DESC LIMIT 50;`,
      [userId],
    );
    return (res.rows ?? []).map((r) => mapOutboxRow(r as Record<string, unknown>));
  },

  async retryPermanentFailure(userId: string, operationId: string): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `UPDATE sync_outbox
         SET status = 'pending', attempt_count = 0, next_retry_at = NULL,
             last_error_code = NULL, last_error_message = NULL
         WHERE owner_user_id = ? AND operation_id = ?;`,
        [userId, operationId],
      );
    });
  },

  async discardOperation(userId: string, operationId: string): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `DELETE FROM sync_outbox WHERE owner_user_id = ? AND operation_id = ?;`,
        [userId, operationId],
      );
    });
  },

  async getSyncCursor(userId: string, key: string): Promise<string | null> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const res = await db.execute(
      `SELECT value FROM sync_metadata WHERE owner_user_id = ? AND key = ? LIMIT 1;`,
      [userId, key],
    );
    const row = res.rows?.[0];
    return row && typeof row.value === 'string' ? row.value : null;
  },

  async setSyncCursor(userId: string, key: string, value: string): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `INSERT INTO sync_metadata (key, owner_user_id, value, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
        [key, userId, value, new Date().toISOString()],
      );
    });
  },
};
