import http from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase, pingDatabase } from './config/database.js';
import { loadEnv } from './config/env.js';
import { createReminderQueueAdapter } from './jobs/reminderQueue.js';
import { createRedisRateLimitClient } from './middleware/rateLimit.js';
import { createLogger } from './utils/logger.js';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL);
  const reminderQueue = createReminderQueueAdapter({
    mode: env.REMINDER_QUEUE_MODE,
    redisUrl: env.REDIS_URL,
    logger,
  });
  const rateLimitRedisClient =
    env.RATE_LIMIT_STORE === 'redis' && env.REDIS_URL !== undefined
      ? createRedisRateLimitClient(env.REDIS_URL, logger)
      : undefined;

  let draining = false;
  let server: http.Server | undefined;

  try {
    await connectDatabase({
      uri: env.MONGODB_URI,
      connectTimeoutMs: env.DB_CONNECT_TIMEOUT_MS,
      logger,
    });

    const initialHealthy = await pingDatabase(env.DB_HEALTH_TIMEOUT_MS);
    if (!initialHealthy) {
      throw new Error('Initial MongoDB readiness verification failed');
    }

    const app = createApp({
      env,
      logger,
      isDraining: () => draining,
      checkDatabaseReady: () => pingDatabase(env.DB_HEALTH_TIMEOUT_MS),
      reminderQueue,
      ...(rateLimitRedisClient !== undefined ? { rateLimitRedisClient } : {}),
    });

    server = http.createServer(app);

    await new Promise<void>((resolve, reject) => {
      if (server === undefined) {
        reject(new Error('HTTP server not created'));
        return;
      }
      server.once('error', reject);
      server.listen(env.PORT, () => {
        server?.off('error', reject);
        resolve();
      });
    });

    logger.info(
      {
        component: 'server',
        port: env.PORT,
        env: env.NODE_ENV,
      },
      'HTTP server started and ready',
    );
  } catch (err) {
    logger.fatal({ component: 'server', err }, 'Startup failed; cleaning up partial state');
    await disconnectDatabase().catch((closeErr: unknown) => {
      logger.error({ component: 'mongodb', err: closeErr }, 'Cleanup disconnect failed');
    });
    process.exit(1);
  }

  let shutdownPromise: Promise<void> | undefined;

  const shutdown = (signal: NodeJS.Signals): void => {
    if (shutdownPromise !== undefined) {
      return;
    }

    draining = true;
    logger.info({ component: 'server', signal }, 'Shutdown signal received; draining connections');

    shutdownPromise = (async () => {
      let exitCode = 0;

      const forceTimer = setTimeout(() => {
        logger.error(
          { component: 'server' },
          'Graceful shutdown timed out; forcing connection close',
        );
        server?.closeAllConnections?.();
      }, env.SHUTDOWN_TIMEOUT_MS);
      forceTimer.unref();

      try {
        if (server !== undefined) {
          await new Promise<void>((resolve, reject) => {
            server?.close((err) => {
              if (err !== undefined) {
                reject(err);
                return;
              }
              resolve();
            });
          });
        }
        await reminderQueue.close();
        if (rateLimitRedisClient !== undefined && rateLimitRedisClient.status !== 'end') {
          await rateLimitRedisClient.quit().catch(() => {
            rateLimitRedisClient.disconnect();
          });
        }
        await disconnectDatabase();
        logger.info({ component: 'server' }, 'Graceful shutdown completed');
      } catch (err) {
        exitCode = 1;
        logger.error({ component: 'server', err }, 'Error during graceful shutdown');
      } finally {
        clearTimeout(forceTimer);
        process.exit(exitCode);
      }
    })();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void bootstrap();
