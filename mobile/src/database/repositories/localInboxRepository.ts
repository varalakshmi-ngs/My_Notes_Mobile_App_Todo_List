import { accountDatabaseManager } from '../accountDatabaseManager';

export interface LocalInboxItem {
  id: string;
  ownerUserId: string;
  type: string;
  title: string;
  body: string;
  taskId: string | null;
  reminderId: string | null;
  occurrenceKey: string | null;
  isRead: boolean;
  receivedAt: string;
}

function mapInboxRow(row: Record<string, unknown>): LocalInboxItem {
  return {
    id: String(row.id),
    ownerUserId: String(row.owner_user_id),
    type: String(row.type),
    title: String(row.title),
    body: String(row.body),
    taskId: typeof row.task_id === 'string' ? row.task_id : null,
    reminderId: typeof row.reminder_id === 'string' ? row.reminder_id : null,
    occurrenceKey:
      typeof row.occurrence_key === 'string' ? row.occurrence_key : null,
    isRead: Number(row.is_read ?? 0) === 1,
    receivedAt: String(row.received_at),
  };
}

export const localInboxRepository = {
  async upsertItem(
    userId: string,
    item: Omit<LocalInboxItem, 'ownerUserId'>,
  ): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `INSERT INTO notification_inbox (
          id, owner_user_id, type, title, body, task_id, reminder_id,
          occurrence_key, is_read, received_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          is_read = MAX(notification_inbox.is_read, excluded.is_read);`,
        [
          item.id,
          userId,
          item.type,
          item.title,
          item.body,
          item.taskId,
          item.reminderId,
          item.occurrenceKey,
          item.isRead ? 1 : 0,
          item.receivedAt,
        ],
      );
    });
  },

  async listItems(userId: string, limit = 100): Promise<LocalInboxItem[]> {
    const db = accountDatabaseManager.requireDbForUser(userId);
    const res = await db.execute(
      `SELECT * FROM notification_inbox
       WHERE owner_user_id = ?
       ORDER BY received_at DESC LIMIT ?;`,
      [userId, limit],
    );
    return (res.rows ?? []).map((r) => mapInboxRow(r as Record<string, unknown>));
  },

  async markRead(userId: string, id: string): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `UPDATE notification_inbox SET is_read = 1 WHERE owner_user_id = ? AND id = ?;`,
        [userId, id],
      );
    });
  },

  async markAllRead(userId: string): Promise<void> {
    await accountDatabaseManager.runSerializedWrite(userId, async (tx) => {
      await tx.execute(
        `UPDATE notification_inbox SET is_read = 1 WHERE owner_user_id = ?;`,
        [userId],
      );
    });
  },
};
