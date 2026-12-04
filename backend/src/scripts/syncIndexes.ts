import { connectDatabase, disconnectDatabase, pingDatabase } from '../config/database.js';
import { loadEnv } from '../config/env.js';
import { IndexDropProtectionError, syncAllDatabaseIndexes } from '../config/indexes.js';
import { createLogger } from '../utils/logger.js';

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const allowDrops = args.has('--allow-drops');

  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);

  try {
    await connectDatabase({
      uri: env.MONGODB_URI,
      connectTimeoutMs: env.DB_CONNECT_TIMEOUT_MS,
      logger,
    });

    const healthy = await pingDatabase(env.DB_HEALTH_TIMEOUT_MS);
    if (!healthy) {
      throw new Error('MongoDB ping failed before index synchronization');
    }

    const summary = await syncAllDatabaseIndexes({ logger, dryRun, allowDrops });
    const mode = dryRun ? 'dry_run' : allowDrops ? 'sync_with_drops' : 'additive';
    process.stdout.write(`${JSON.stringify({ ok: true, mode, collections: summary })}\n`);
  } catch (err) {
    if (err instanceof IndexDropProtectionError) {
      logger.error(
        { component: 'db_indexes', dropsByCollection: err.dropsByCollection },
        err.message,
      );
    } else {
      logger.error({ component: 'db_indexes', err }, 'Controlled index synchronization failed');
    }
    process.exitCode = 1;
  } finally {
    await disconnectDatabase().catch(() => undefined);
  }
}

void main();
