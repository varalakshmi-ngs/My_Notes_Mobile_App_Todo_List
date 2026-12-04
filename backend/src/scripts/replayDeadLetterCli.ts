import { connectDatabase, disconnectDatabase, pingDatabase } from '../config/database.js';
import { loadEnv } from '../config/env.js';
import { createReminderQueueAdapter } from '../jobs/reminderQueue.js';
import { replayDeadLetterOccurrence } from '../jobs/replayDeadLetter.js';
import { ReminderRepository } from '../repositories/reminder.repository.js';
import { ReminderOccurrenceRepository } from '../repositories/reminderOccurrence.repository.js';
import { createLogger } from '../utils/logger.js';

function resolveOccurrenceIdArg(argv: string[]): string | undefined {
  const eqFlag = argv.find((arg) => arg.startsWith('--occurrence-id='));
  if (eqFlag !== undefined) {
    return eqFlag.slice('--occurrence-id='.length).trim();
  }
  const idx = argv.indexOf('--occurrence-id');
  if (idx !== -1 && argv[idx + 1] !== undefined) {
    return argv[idx + 1]?.trim();
  }
  const envVal = process.env.REPLAY_OCCURRENCE_ID?.trim();
  return envVal && envVal.length > 0 ? envVal : undefined;
}

async function main(): Promise<void> {
  const occurrenceId = resolveOccurrenceIdArg(process.argv.slice(2));
  if (occurrenceId === undefined || occurrenceId.length === 0) {
    process.stderr.write(
      'Usage: node dist/scripts/replayDeadLetterCli.js --occurrence-id <objectId>\n',
    );
    process.exit(1);
  }

  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);
  const queue = createReminderQueueAdapter({
    mode: env.REMINDER_QUEUE_MODE,
    redisUrl: env.REDIS_URL,
    logger,
  });

  try {
    await connectDatabase({
      uri: env.MONGODB_URI,
      connectTimeoutMs: env.DB_CONNECT_TIMEOUT_MS,
      logger,
    });
    if (!(await pingDatabase(env.DB_HEALTH_TIMEOUT_MS))) {
      throw new Error('MongoDB ping failed before dead-letter replay');
    }

    const replayed = await replayDeadLetterOccurrence({
      occurrenceId,
      occurrences: new ReminderOccurrenceRepository(),
      reminders: new ReminderRepository(),
      queue,
      logger,
    });

    if (!replayed) {
      process.stderr.write(
        `${JSON.stringify({ ok: false, occurrenceId, reason: 'not_found_or_not_dead_letter' })}\n`,
      );
      process.exitCode = 1;
    } else {
      process.stdout.write(`${JSON.stringify({ ok: true, occurrenceId, replayed: true })}\n`);
    }
  } finally {
    await queue.close().catch(() => undefined);
    await disconnectDatabase().catch(() => undefined);
  }
}

void main();
