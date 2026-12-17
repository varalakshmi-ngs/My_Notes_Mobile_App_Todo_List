import type { DB } from '@op-engineering/op-sqlite';
import { appLogger } from '../../services/logging/logger';

interface MigrationStep {
  version: number;
  statements: string[];
}

const MIGRATIONS: MigrationStep[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS tasks (
        local_id TEXT PRIMARY KEY,
        server_id TEXT,
        owner_user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        category TEXT,
        priority TEXT NOT NULL DEFAULT 'medium',
        status TEXT NOT NULL DEFAULT 'pending',
        due_at TEXT,
        completed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        server_version INTEGER NOT NULL DEFAULT 1,
        sync_status TEXT NOT NULL DEFAULT 'synced'
      );`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_owner_server_id ON tasks (owner_user_id, server_id) WHERE server_id IS NOT NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_tasks_owner_active ON tasks (owner_user_id, deleted_at, status, due_at, updated_at);`,
      `CREATE INDEX IF NOT EXISTS idx_tasks_owner_sync ON tasks (owner_user_id, sync_status);`,
      `CREATE TABLE IF NOT EXISTS reminders (
        local_id TEXT PRIMARY KEY,
        server_id TEXT,
        owner_user_id TEXT NOT NULL,
        task_local_id TEXT,
        task_server_id TEXT,
        title TEXT NOT NULL,
        notes TEXT,
        scheduled_at TEXT NOT NULL,
        timezone TEXT NOT NULL,
        repeat_rule TEXT NOT NULL DEFAULT 'none',
        status TEXT NOT NULL DEFAULT 'scheduled',
        last_triggered_at TEXT,
        next_trigger_at TEXT,
        cancel_reason TEXT,
        server_version INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_status TEXT NOT NULL DEFAULT 'synced'
      );`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_reminders_owner_server_id ON reminders (owner_user_id, server_id) WHERE server_id IS NOT NULL;`,
      `CREATE INDEX IF NOT EXISTS idx_reminders_owner_active ON reminders (owner_user_id, deleted_at, status, scheduled_at);`,
      `CREATE TABLE IF NOT EXISTS notification_inbox (
        id TEXT PRIMARY KEY,
        owner_user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        task_id TEXT,
        reminder_id TEXT,
        occurrence_key TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        received_at TEXT NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_inbox_owner_received ON notification_inbox (owner_user_id, received_at DESC);`,
      `CREATE TABLE IF NOT EXISTS sync_outbox (
        operation_id TEXT PRIMARY KEY,
        owner_user_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        operation_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        base_version INTEGER,
        status TEXT NOT NULL DEFAULT 'pending',
        attempt_count INTEGER NOT NULL DEFAULT 0,
        next_retry_at TEXT,
        created_at TEXT NOT NULL,
        last_error_code TEXT,
        last_error_message TEXT,
        depends_on_operation_id TEXT
      );`,
      `CREATE INDEX IF NOT EXISTS idx_outbox_owner_status ON sync_outbox (owner_user_id, status, next_retry_at, created_at);`,
      `CREATE TABLE IF NOT EXISTS sync_metadata (
        key TEXT PRIMARY KEY,
        owner_user_id TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS notification_schedule (
        id TEXT PRIMARY KEY,
        owner_user_id TEXT NOT NULL,
        reminder_id TEXT NOT NULL,
        task_id TEXT,
        native_notification_id TEXT NOT NULL,
        trigger_at_ms INTEGER NOT NULL,
        status TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_notif_sched_owner ON notification_schedule (owner_user_id, reminder_id);`,
    ],
  },
];

export async function runAccountDatabaseMigrations(db: DB): Promise<void> {
  await db.execute('PRAGMA foreign_keys = ON;');
  await db.execute('PRAGMA journal_mode = WAL;');

  await db.execute(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  );`);

  const appliedRes = await db.execute(
    'SELECT version FROM schema_migrations ORDER BY version ASC;',
  );
  const appliedSet = new Set<number>();
  for (const row of appliedRes.rows ?? []) {
    if (typeof row.version === 'number') {
      appliedSet.add(row.version);
    }
  }

  for (const migration of MIGRATIONS) {
    if (appliedSet.has(migration.version)) {
      continue;
    }

    await db.transaction(async (tx) => {
      for (const sql of migration.statements) {
        await tx.execute(sql);
      }
      await tx.execute(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?);',
        [migration.version, new Date().toISOString()],
      );
    });

    appLogger.info({
      event: 'sqlite.migration_applied',
      version: migration.version,
    });
  }
}
