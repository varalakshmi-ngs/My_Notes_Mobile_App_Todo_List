import { connectDatabase, disconnectDatabase, pingDatabase } from './config/database.js';
import { loadEnv } from './config/env.js';
import { CleanupWorker } from './jobs/cleanup.worker.js';
import { ReconcilerWorker } from './jobs/reconciler.worker.js';
import {
  ReminderProcessor,
  startBullMqReminderWorker,
  type BullMqWorkerHandle,
} from './jobs/reminder.worker.js';
import { createReminderQueueAdapter } from './jobs/reminderQueue.js';
import { DeviceTokenRepository } from './repositories/deviceToken.repository.js';
import { ReminderRepository } from './repositories/reminder.repository.js';
import { ReminderOccurrenceRepository } from './repositories/reminderOccurrence.repository.js';
import { TaskRepository } from './repositories/task.repository.js';
import { UserRepository } from './repositories/user.repository.js';
import { NotificationService, createPushDeliveryAdapter } from './services/notification.service.js';
import { createLogger } from './utils/logger.js';

async function bootstrapWorker(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);

  const queue = createReminderQueueAdapter({
    mode: env.REMINDER_QUEUE_MODE,
    redisUrl: env.REDIS_URL,
    logger,
  });

  let bullMqWorker: BullMqWorkerHandle | undefined;
  let reconciler: ReconcilerWorker | undefined;
  let cleanup: CleanupWorker | undefined;

  try {
    await connectDatabase({
      uri: env.MONGODB_URI,
      connectTimeoutMs: env.DB_CONNECT_TIMEOUT_MS,
      logger,
    });

    const dbHealthy = await pingDatabase(env.DB_HEALTH_TIMEOUT_MS);
    if (!dbHealthy) {
      throw new Error('Initial MongoDB readiness verification failed for worker');
    }

    if (env.REMINDER_QUEUE_MODE === 'bullmq') {
      const redisReady = await queue.isReady();
      if (!redisReady) {
        throw new Error('Initial Redis readiness verification failed for bullmq worker');
      }
    }

    const reminderRepo = new ReminderRepository();
    const occurrenceRepo = new ReminderOccurrenceRepository();
    const taskRepo = new TaskRepository();
    const userRepo = new UserRepository();
    const deviceTokenRepo = new DeviceTokenRepository();
    const pushAdapter = createPushDeliveryAdapter(env);
    const notificationService = new NotificationService(deviceTokenRepo, pushAdapter, logger);

    const processor = new ReminderProcessor({
      env,
      reminders: reminderRepo,
      occurrences: occurrenceRepo,
      tasks: taskRepo,
      users: userRepo,
      notifications: notificationService,
      queue,
      logger,
    });

    if (env.REMINDER_QUEUE_MODE === 'bullmq' && env.REDIS_URL !== undefined) {
      bullMqWorker = startBullMqReminderWorker({
        redisUrl: env.REDIS_URL,
        concurrency: env.REMINDER_WORKER_CONCURRENCY,
        processor,
        logger,
      });
    }

    if (env.REMINDER_QUEUE_MODE !== 'disabled') {
      reconciler = new ReconcilerWorker({
        env,
        reminders: reminderRepo,
        occurrences: occurrenceRepo,
        queue,
        processor,
        logger,
      });
      reconciler.start();

      cleanup = new CleanupWorker({
        occurrences: occurrenceRepo,
        deviceTokens: deviceTokenRepo,
        retentionDays: env.REMINDER_RETENTION_DAYS,
        logger,
      });
      cleanup.start();

      // Run one initial reconciliation sweep immediately on boot
      await reconciler.runSweep();
    }

    logger.info(
      {
        component: 'worker',
        env: env.NODE_ENV,
        queueMode: env.REMINDER_QUEUE_MODE,
        pushMode: env.PUSH_DELIVERY_MODE,
        workerId: processor.workerId,
      },
      'Reminder worker started and ready',
    );
  } catch (err) {
    logger.fatal({ component: 'worker', err }, 'Worker startup failed; cleaning up');
    await bullMqWorker?.close().catch(() => undefined);
    await queue.close().catch(() => undefined);
    await disconnectDatabase().catch(() => undefined);
    process.exit(1);
  }

  let shutdownPromise: Promise<void> | undefined;

  const shutdown = (signal: NodeJS.Signals): void => {
    if (shutdownPromise !== undefined) {
      return;
    }

    logger.info({ component: 'worker', signal }, 'Worker shutdown signal received; draining');

    shutdownPromise = (async () => {
      let exitCode = 0;
      const forceTimer = setTimeout(() => {
        logger.error({ component: 'worker' }, 'Worker graceful shutdown timed out');
        process.exit(1);
      }, env.SHUTDOWN_TIMEOUT_MS);
      forceTimer.unref();

      try {
        await reconciler?.stop();
        await cleanup?.stop();
        await bullMqWorker?.close();
        await queue.close();
        await disconnectDatabase();
        logger.info({ component: 'worker' }, 'Worker graceful shutdown completed');
      } catch (err) {
        exitCode = 1;
        logger.error({ component: 'worker', err }, 'Error during worker shutdown');
      } finally {
        clearTimeout(forceTimer);
        process.exit(exitCode);
      }
    })();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void bootstrapWorker();
