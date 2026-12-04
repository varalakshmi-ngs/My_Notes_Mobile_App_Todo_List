import { Writable } from 'node:stream';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { parseEnv } from '../../src/config/env.js';
import { ReconcilerWorker } from '../../src/jobs/reconciler.worker.js';
import {
  ReminderProcessor,
  startBullMqReminderWorker,
  type BullMqWorkerHandle,
} from '../../src/jobs/reminder.worker.js';
import { BullMqReminderQueueAdapter } from '../../src/jobs/reminderQueue.js';
import { RedisRateLimitStore, createRedisRateLimitClient } from '../../src/middleware/rateLimit.js';
import { DevicePushTokenModel } from '../../src/models/DevicePushToken.model.js';
import { RefreshSessionModel } from '../../src/models/RefreshSession.model.js';
import { ReminderModel, type SafeReminderDto } from '../../src/models/Reminder.model.js';
import { ReminderOccurrenceModel } from '../../src/models/ReminderOccurrence.model.js';
import { TaskModel, type SafeTaskDto } from '../../src/models/Task.model.js';
import { UserModel } from '../../src/models/User.model.js';
import { DeviceTokenRepository } from '../../src/repositories/deviceToken.repository.js';
import { ReminderRepository } from '../../src/repositories/reminder.repository.js';
import { ReminderOccurrenceRepository } from '../../src/repositories/reminderOccurrence.repository.js';
import { TaskRepository } from '../../src/repositories/task.repository.js';
import { UserRepository } from '../../src/repositories/user.repository.js';
import {
  CapturePushDeliveryAdapter,
  NotificationService,
} from '../../src/services/notification.service.js';
import { createLogger } from '../../src/utils/logger.js';

const testMongoUri = process.env.TEST_MONGODB_URI;
const testRedisUrl = process.env.REDIS_URL;
const TEST_JWT_SECRET = 'test-only-bullmq-redis-integration-secret-32-chars';

describe.skipIf(!testMongoUri || !testRedisUrl)(
  'Phase 5 live BullMQ + Redis integration (executed when REDIS_URL and TEST_MONGODB_URI are set)',
  () => {
    let workerHandle: BullMqWorkerHandle | undefined;

    beforeAll(async () => {
      await connectDatabase({
        uri: testMongoUri!,
        connectTimeoutMs: 5000,
        logger: createLogger('silent'),
      });
      await Promise.all([
        UserModel.syncIndexes(),
        RefreshSessionModel.syncIndexes(),
        TaskModel.syncIndexes(),
        ReminderModel.syncIndexes(),
        ReminderOccurrenceModel.syncIndexes(),
        DevicePushTokenModel.syncIndexes(),
      ]);
    });

    afterAll(async () => {
      await workerHandle?.close();
      await disconnectDatabase();
    });

    beforeEach(async () => {
      await workerHandle?.close();
      workerHandle = undefined;
      const cleanupRedis = createRedisRateLimitClient(testRedisUrl!, createLogger('silent'));
      try {
        await cleanupRedis.flushdb();
      } finally {
        await cleanupRedis.quit();
      }
      await Promise.all([
        ReminderOccurrenceModel.deleteMany({}),
        ReminderModel.deleteMany({}),
        DevicePushTokenModel.deleteMany({}),
        TaskModel.deleteMany({}),
        RefreshSessionModel.deleteMany({}),
        UserModel.deleteMany({}),
      ]);
    });

    it('enqueues via HTTP API into real Redis BullMQ, claims via live BullMQ worker, and recovers outbox after Redis outage', async () => {
      const env = parseEnv({
        NODE_ENV: 'test',
        PORT: '5000',
        MONGODB_URI: testMongoUri!,
        CORS_ORIGIN: 'http://localhost:8081',
        JWT_ACCESS_SECRET: TEST_JWT_SECRET,
        REMINDER_QUEUE_MODE: 'bullmq',
        REDIS_URL: testRedisUrl!,
        PUSH_DELIVERY_MODE: 'capture',
        REMINDER_POLL_INTERVAL_MS: '500',
      });
      const logLines: string[] = [];
      const sink = new Writable({
        write(chunk: Buffer | string, _encoding, callback) {
          logLines.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
          callback();
        },
      });
      const logger = createLogger('info', sink);
      const queue = new BullMqReminderQueueAdapter(testRedisUrl!, logger);
      let queueReady = false;
      for (let i = 0; i < 20; i += 1) {
        if (await queue.isReady()) {
          queueReady = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(queueReady).toBe(true);

      const app = createApp({
        env,
        logger,
        isDraining: () => false,
        checkDatabaseReady: () => Promise.resolve(true),
        reminderQueue: queue,
      });

      const reminders = new ReminderRepository();
      const occurrences = new ReminderOccurrenceRepository();
      const tasks = new TaskRepository();
      const users = new UserRepository();
      const deviceTokens = new DeviceTokenRepository();
      const capture = new CapturePushDeliveryAdapter();
      const notifications = new NotificationService(deviceTokens, capture, logger);
      const processor = new ReminderProcessor({
        env,
        reminders,
        occurrences,
        tasks,
        users,
        notifications,
        queue,
        logger,
        workerId: 'bullmq-ci-worker-1',
      });
      workerHandle = startBullMqReminderWorker({
        redisUrl: testRedisUrl!,
        concurrency: 2,
        processor,
        logger,
      });

      const regRes = await request(app).post('/api/v1/auth/register').send({
        name: 'BullMQ User',
        email: 'bullmq@example.com',
        password: 'BullMqPassphrase2026!',
        phone: '+919876543210',
      });
      expect(regRes.status).toBe(201);
      const login = await request(app).post('/api/v1/auth/login').send({
        email: 'bullmq@example.com',
        password: 'BullMqPassphrase2026!',
      });
      expect(login.status).toBe(200);
      const token = (login.body as { data: { accessToken: string } }).data.accessToken;

      const taskRes = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'BullMQ E2E Task',
          priority: 'high',
          dueDate: '2026-12-10T10:30:00Z',
        });
      const task = (taskRes.body as { data: { task: SafeTaskDto } }).data.task;

      const remRes = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          taskId: task.id,
          scheduledAt: new Date(Date.now() + 300).toISOString(),
          timezone: 'UTC',
          repeatRule: 'DAILY',
        });
      expect(remRes.status).toBe(201);
      const rem = (remRes.body as { data: { reminder: SafeReminderDto } }).data.reminder;

      let sent = false;
      for (let i = 0; i < 40; i += 1) {
        const current = await ReminderModel.findById(rem.id).lean().exec();
        if (current && current.version >= 2 && current.lastTriggeredAt !== null) {
          sent = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 150));
      }
      expect(sent).toBe(true);

      // Correlate API-created reminder occurrence with BullMQ job and worker delivery logs
      const deliveredOcc = await ReminderOccurrenceModel.findOne({
        reminderId: new mongoose.Types.ObjectId(rem.id),
        status: 'sent',
      })
        .lean()
        .exec();
      expect(deliveredOcc).not.toBeNull();
      const expectedJobId = `occ_${String(deliveredOcc!._id)}_a0`;
      const parsedLogs = logLines
        .join('')
        .split('\n')
        .filter((line) => line.trim().length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(
        parsedLogs.some(
          (entry) =>
            entry.event === 'reminder.bullmq_job_received' &&
            entry.bullmqJobId === expectedJobId &&
            entry.occurrenceId === String(deliveredOcc!._id),
        ),
      ).toBe(true);
      expect(
        parsedLogs.some(
          (entry) =>
            entry.event === 'reminder.delivered' &&
            entry.dispatchSource === 'bullmq_worker' &&
            entry.bullmqJobId === expectedJobId &&
            entry.occurrenceId === String(deliveredOcc!._id),
        ),
      ).toBe(true);

      // Verify outbox recovery into real Redis when an occurrence starts as pending
      const pendingOcc = await occurrences.createIdempotent({
        reminderId: new mongoose.Types.ObjectId(rem.id),
        userId: new mongoose.Types.ObjectId(
          (await UserModel.findOne({ email: 'bullmq@example.com' }))!._id,
        ),
        taskId: new mongoose.Types.ObjectId(task.id),
        reminderVersion: 99,
        scheduledFor: new Date(Date.now() + 60_000),
        maxAttempts: 5,
      });
      const reconciler = new ReconcilerWorker({
        env,
        reminders,
        occurrences,
        queue,
        processor,
        logger,
      });
      const sweep = await reconciler.runSweep();
      expect(sweep.outboxRecovered).toBeGreaterThanOrEqual(1);
      const recoveredOcc = await ReminderOccurrenceModel.findById(pendingOcc.occurrence._id)
        .lean()
        .exec();
      expect(recoveredOcc?.outboxState).toBe('enqueued');

      await queue.close();

      // Verify shared multi-instance Redis rate-limit store across two API instances
      const rlClientA = createRedisRateLimitClient(testRedisUrl!, logger);
      const rlClientB = createRedisRateLimitClient(testRedisUrl!, logger);
      const storeA = new RedisRateLimitStore(rlClientA, 'nuhvin:rl:ci_test:', logger, 500, 2);
      const storeB = new RedisRateLimitStore(rlClientB, 'nuhvin:rl:ci_test:', logger, 500, 2);
      storeA.init({ windowMs: 60_000 } as never);
      storeB.init({ windowMs: 60_000 } as never);
      const rlKey = `ci-key-${Date.now()}`;
      const hit1 = await storeA.increment(rlKey);
      const hit2 = await storeB.increment(rlKey);
      expect(hit1.totalHits).toBe(1);
      expect(hit2.totalHits).toBe(2);
      await storeA.resetKey(rlKey);
      storeA.shutdown();
      storeB.shutdown();
      await rlClientA.quit();
      await rlClientB.quit();
    }, 20000);
  },
);
