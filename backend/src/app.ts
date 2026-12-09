import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type Application, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import type { AppEnv } from './config/env.js';
import { AuthController } from './controllers/auth.controller.js';
import { DeviceController } from './controllers/device.controller.js';
import { ReminderController } from './controllers/reminder.controller.js';
import { TaskController } from './controllers/task.controller.js';
import { createReminderQueueAdapter, type ReminderQueuePort } from './jobs/reminderQueue.js';
import { createAuthenticateMiddleware } from './middleware/authenticate.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import {
  RedisRateLimitStore,
  createAuthRateLimiters,
  createRateLimiter,
  createRedisRateLimitClient,
} from './middleware/rateLimit.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { DeviceTokenRepository } from './repositories/deviceToken.repository.js';
import { RefreshSessionRepository } from './repositories/refreshSession.repository.js';
import { ReminderRepository } from './repositories/reminder.repository.js';
import { ReminderOccurrenceRepository } from './repositories/reminderOccurrence.repository.js';
import { TaskRepository } from './repositories/task.repository.js';
import { UserRepository } from './repositories/user.repository.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createDeviceRouter } from './routes/device.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createApiV1Router } from './routes/index.js';
import { createReminderRouter } from './routes/reminder.routes.js';
import { createTaskRouter } from './routes/task.routes.js';
import { AuthService } from './services/auth.service.js';
import { UserService } from './services/user.service.js';
import {
  NotificationService,
  createPushDeliveryAdapter,
  type PushDeliveryAdapter,
} from './services/notification.service.js';
import { ReminderService } from './services/reminder.service.js';
import { TaskService } from './services/task.service.js';
import {
  createRecoveryDeliveryAdapter,
  type RecoveryDeliveryAdapter,
} from './services/recoveryDelivery.service.js';
import { ApiError } from './utils/ApiError.js';
import { createRequestLoggerMiddleware } from './utils/logger.js';
import { AppMetricsRegistry, collectOperationalMetricsText } from './utils/metrics.js';

export interface AppDependencies {
  env: AppEnv;
  logger: Logger;
  isDraining: () => boolean;
  checkDatabaseReady: () => Promise<boolean>;
  recoveryDelivery?: RecoveryDeliveryAdapter;
  reminderQueue?: ReminderQueuePort;
  pushDelivery?: PushDeliveryAdapter;
  rateLimitRedisClient?: Redis;
  metricsRegistry?: AppMetricsRegistry;
  extraApiRoutes?: (app: Application) => void;
}

function loadSwaggerDocument(): Record<string, unknown> {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const specPath = resolve(currentDir, '../openapi/openapi.yaml');
  const raw = readFileSync(specPath, 'utf8');
  return YAML.parse(raw) as Record<string, unknown>;
}

function createSwaggerAuthGuard(env: AppEnv): RequestHandler {
  return (req, _res, next) => {
    if (env.NODE_ENV !== 'production') {
      next();
      return;
    }

    const token = req.headers['x-swagger-token'];
    const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    const supplied = typeof token === 'string' ? token : bearer;

    if (
      env.SWAGGER_ACCESS_TOKEN !== undefined &&
      supplied !== undefined &&
      supplied === env.SWAGGER_ACCESS_TOKEN
    ) {
      next();
      return;
    }

    next(new ApiError(403, 'Documentation access is restricted', 'DOCS_FORBIDDEN'));
  };
}

function createMetricsAuthGuard(env: AppEnv): RequestHandler {
  return (req, _res, next) => {
    if (env.NODE_ENV !== 'production') {
      next();
      return;
    }

    const token = req.headers['x-metrics-token'];
    const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    const supplied = typeof token === 'string' ? token : bearer;

    if (
      env.METRICS_ACCESS_TOKEN !== undefined &&
      supplied !== undefined &&
      supplied === env.METRICS_ACCESS_TOKEN
    ) {
      next();
      return;
    }

    next(new ApiError(403, 'Metrics access is restricted', 'METRICS_FORBIDDEN'));
  };
}

export function createApp(deps: AppDependencies): Application {
  const { env, logger, isDraining, checkDatabaseReady, extraApiRoutes } = deps;
  const app = express();
  const metricsRegistry = deps.metricsRegistry ?? new AppMetricsRegistry();

  let ownedRateLimitRedisClient: Redis | undefined;
  const rateLimitRedisClient =
    deps.rateLimitRedisClient ??
    (env.RATE_LIMIT_STORE === 'redis' && env.REDIS_URL !== undefined
      ? (ownedRateLimitRedisClient = createRedisRateLimitClient(env.REDIS_URL, logger))
      : undefined);

  if (ownedRateLimitRedisClient !== undefined) {
    app.locals.closeRateLimitClient = async (): Promise<void> => {
      if (ownedRateLimitRedisClient && ownedRateLimitRedisClient.status !== 'end') {
        await ownedRateLimitRedisClient.quit().catch(() => {
          ownedRateLimitRedisClient?.disconnect();
        });
      }
    };
  }

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestIdMiddleware);
  app.use(helmet());

  const allowedOrigins = new Set(env.CORS_ORIGINS);
  app.use(
    cors({
      origin(origin, callback) {
        if (origin === undefined) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(new ApiError(403, 'Origin not allowed by CORS', 'CORS_FORBIDDEN'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'X-Request-Id',
        'X-Swagger-Token',
        'Idempotency-Key',
        'If-Match',
      ],
      exposedHeaders: ['X-Request-Id', 'Idempotency-Replayed'],
    }),
  );

  app.use(metricsRegistry.middleware());
  app.use(createRequestLoggerMiddleware(logger));
  app.use(express.json({ limit: env.BODY_LIMIT }));
  app.use(express.urlencoded({ extended: false, limit: env.BODY_LIMIT }));
  if (env.NODE_ENV !== 'development') {
    app.use(
      createRateLimiter({
        windowMs: env.RATE_LIMIT_WINDOW_MS,
        max: env.RATE_LIMIT_MAX,
        ...(rateLimitRedisClient !== undefined
          ? { store: new RedisRateLimitStore(rateLimitRedisClient, 'nuhvin:rl:global:', logger) }
          : {}),
      }),
    );
  }

  app.use(
    '/health',
    createHealthRouter({
      isDraining,
      checkDatabaseReady,
    }),
  );

  const userRepository = new UserRepository();
  const refreshSessionRepository = new RefreshSessionRepository();
  const recoveryDelivery = deps.recoveryDelivery ?? createRecoveryDeliveryAdapter(env);
  const authService = new AuthService({
    env,
    logger,
    userRepository,
    refreshSessionRepository,
    recoveryDelivery,
  });
  const userService = new UserService({ userRepository });
  const authController = new AuthController(authService, userService);
  const authenticate = createAuthenticateMiddleware({
    env,
    userRepository,
    refreshSessionRepository,
  });
  const authRateLimiters = createAuthRateLimiters(env, rateLimitRedisClient, logger);
  const authRouter = createAuthRouter({
    controller: authController,
    authenticate,
    rateLimiters: authRateLimiters,
  });

  const taskRepository = new TaskRepository();
  const reminderRepository = new ReminderRepository();
  const reminderOccurrenceRepository = new ReminderOccurrenceRepository();
  const deviceTokenRepository = new DeviceTokenRepository();
  const reminderQueue =
    deps.reminderQueue ??
    createReminderQueueAdapter({
      mode: env.REMINDER_QUEUE_MODE,
      redisUrl: env.REDIS_URL,
      logger,
    });
  const pushAdapter = deps.pushDelivery ?? createPushDeliveryAdapter(env);
  const notificationService = new NotificationService(deviceTokenRepository, pushAdapter, logger);
  const reminderService = new ReminderService(
    reminderRepository,
    reminderOccurrenceRepository,
    taskRepository,
    reminderQueue,
    env.REMINDER_MAX_ATTEMPTS,
    logger,
  );
  const reminderController = new ReminderController(reminderService);
  const reminderRouter = createReminderRouter({
    controller: reminderController,
    authenticate,
  });
  const deviceController = new DeviceController(notificationService);
  const deviceRouter = createDeviceRouter({
    controller: deviceController,
    authenticate,
  });

  const taskService = new TaskService(taskRepository, logger, reminderService);
  const taskController = new TaskController(taskService);
  const taskRouter = createTaskRouter({
    controller: taskController,
    authenticate,
  });

  app.use('/api/v1', createApiV1Router({ authRouter, taskRouter, reminderRouter, deviceRouter }));

  if (env.ENABLE_METRICS) {
    const metricsGuard = createMetricsAuthGuard(env);
    app.get('/metrics', metricsGuard, async (_req, res, next) => {
      try {
        const text = await collectOperationalMetricsText({
          registry: metricsRegistry,
          checkDatabaseReady,
          reminderQueue,
          getOccurrenceMetrics: (now) => reminderOccurrenceRepository.getMetrics(now),
        });
        res.status(200).setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
        res.send(text);
      } catch (err) {
        next(err);
      }
    });
  }

  if (env.ENABLE_SWAGGER) {
    const swaggerDoc = loadSwaggerDocument();
    const swaggerGuard = createSwaggerAuthGuard(env);
    app.get('/docs/openapi.json', swaggerGuard, (_req, res) => {
      res.status(200).json(swaggerDoc);
    });
    app.use('/docs', swaggerGuard, swaggerUi.serve, swaggerUi.setup(swaggerDoc));
  }

  if (extraApiRoutes !== undefined) {
    extraApiRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
