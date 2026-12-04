import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { Writable } from 'node:stream';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { parseEnv } from '../../src/config/env.js';
import { ReconcilerWorker } from '../../src/jobs/reconciler.worker.js';
import { ReminderProcessor } from '../../src/jobs/reminder.worker.js';
import {
  MongoPollReminderQueueAdapter,
  type ReminderQueuePort,
} from '../../src/jobs/reminderQueue.js';
import { replayDeadLetterOccurrence } from '../../src/jobs/replayDeadLetter.js';
import { DevicePushTokenModel } from '../../src/models/DevicePushToken.model.js';
import { ReminderModel } from '../../src/models/Reminder.model.js';
import { ReminderOccurrenceModel } from '../../src/models/ReminderOccurrence.model.js';
import { TaskModel } from '../../src/models/Task.model.js';
import { UserModel } from '../../src/models/User.model.js';
import { DeviceTokenRepository } from '../../src/repositories/deviceToken.repository.js';
import { ReminderRepository } from '../../src/repositories/reminder.repository.js';
import { ReminderOccurrenceRepository } from '../../src/repositories/reminderOccurrence.repository.js';
import { TaskRepository } from '../../src/repositories/task.repository.js';
import { UserRepository } from '../../src/repositories/user.repository.js';
import {
  CapturePushDeliveryAdapter,
  NotificationService,
  type PushBatchResult,
  type PushDeliveryAdapter,
} from '../../src/services/notification.service.js';
import { ReminderService } from '../../src/services/reminder.service.js';
import { sha256Hex } from '../../src/utils/crypto.js';
import { createLogger } from '../../src/utils/logger.js';

const testMongoUri = process.env.TEST_MONGODB_URI;
const TEST_JWT_SECRET = 'test-only-worker-reliability-secret-32-chars-min';

function buildEnv(overrides: Record<string, string | undefined> = {}) {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: testMongoUri ?? 'mongodb://127.0.0.1:27017/nuhvin_worker_test',
    CORS_ORIGIN: 'http://localhost:8081',
    JWT_ACCESS_SECRET: TEST_JWT_SECRET,
    LOG_LEVEL: 'info',
    REMINDER_QUEUE_MODE: 'mongo_poll',
    PUSH_DELIVERY_MODE: 'capture',
    REMINDER_MAX_ATTEMPTS: '3',
    REMINDER_BASE_BACKOFF_MS: '100',
    REMINDER_MAX_BACKOFF_MS: '1000',
    REMINDER_JITTER_MAX_MS: '10',
    REMINDER_LEASE_DURATION_MS: '5000',
    REMINDER_POLL_INTERVAL_MS: '500',
    REMINDER_MISSED_WINDOW_HOURS: '24',
    ...overrides,
  });
}

describe.skipIf(!testMongoUri)(
  'Phase 4 worker durability, concurrency, recovery & delivery (MongoDB)',
  () => {
    beforeAll(async () => {
      await connectDatabase({
        uri: testMongoUri!,
        connectTimeoutMs: 5000,
        logger: createLogger('silent'),
      });
      await Promise.all([
        UserModel.syncIndexes(),
        TaskModel.syncIndexes(),
        ReminderModel.syncIndexes(),
        ReminderOccurrenceModel.syncIndexes(),
        DevicePushTokenModel.syncIndexes(),
      ]);
    });

    afterAll(async () => {
      await disconnectDatabase();
    });

    beforeEach(async () => {
      await Promise.all([
        ReminderOccurrenceModel.deleteMany({}),
        ReminderModel.deleteMany({}),
        DevicePushTokenModel.deleteMany({}),
        TaskModel.deleteMany({}),
        UserModel.deleteMany({}),
      ]);
    });

    async function seedUserAndTask(title = 'Pay electric bill') {
      const user = await UserModel.create({
        name: 'Worker Test User',
        email: `worker_${String(new mongoose.Types.ObjectId())}@example.com`,
        passwordHash: 'argon2-placeholder-hash',
        status: 'active',
        credentialVersion: 1,
      });
      const task = await TaskModel.create({
        userId: user._id,
        title,
        description: 'Private account number 998877',
        priority: 'medium',
        status: 'pending',
        version: 1,
      });
      return { user, task };
    }

    it('prevents duplicate delivery across 5 concurrent workers and records explicit no_active_devices outcome', async () => {
      const { user, task } = await seedUserAndTask();
      const env = buildEnv();
      const logger = createLogger('silent');
      const reminders = new ReminderRepository();
      const occurrences = new ReminderOccurrenceRepository();
      const tasks = new TaskRepository();
      const users = new UserRepository();
      const deviceTokens = new DeviceTokenRepository();
      const capture = new CapturePushDeliveryAdapter();
      const notifications = new NotificationService(deviceTokens, capture, logger);
      const queue = new MongoPollReminderQueueAdapter();
      const service = new ReminderService(
        reminders,
        occurrences,
        tasks,
        queue,
        env.REMINDER_MAX_ATTEMPTS,
        logger,
      );

      const dueAt = new Date(Date.now() - 1000);
      const { reminder } = await service.createReminder({
        userId: String(user._id),
        body: {
          taskId: String(task._id),
          scheduledAt: dueAt,
          timezone: 'UTC',
          repeatRule: 'DAILY',
        },
        requestId: 'req-concurrent-01',
      });

      const initialOcc = await ReminderOccurrenceModel.findOne({ reminderId: reminder.id })
        .lean()
        .exec();
      expect(initialOcc).not.toBeNull();

      // Launch 5 parallel workers claiming the same occurrence ID
      const results = await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          new ReminderProcessor({
            env,
            reminders,
            occurrences,
            tasks,
            users,
            notifications,
            queue,
            logger,
            workerId: `worker-${idx}`,
          }).processOccurrence(String(initialOcc!._id)),
        ),
      );

      const sentResults = results.filter((r) => r.action === 'sent');
      const noopResults = results.filter((r) => r.action === 'noop_not_claimable');
      expect(sentResults).toHaveLength(1);
      expect(noopResults).toHaveLength(4);
      expect(sentResults[0]).toMatchObject({
        action: 'sent',
        deliveryOutcome: 'no_active_devices',
      });

      // Recurring reminder advanced to next day and created exactly 1 next occurrence
      const updatedReminder = await ReminderModel.findById(reminder.id).lean().exec();
      expect(updatedReminder?.status).toBe('scheduled');
      expect(updatedReminder?.lastTriggeredAt).not.toBeNull();
      expect(updatedReminder?.scheduledAt.getTime()).toBeGreaterThan(dueAt.getTime());

      const allOccs = await ReminderOccurrenceModel.find({ reminderId: reminder.id }).lean().exec();
      expect(allOccs).toHaveLength(2);
      expect(allOccs.filter((o) => o.status === 'sent')).toHaveLength(1);
      expect(allOccs.filter((o) => o.status === 'scheduled')).toHaveLength(1);
    });

    it('handles transient retries with backoff, permanent token errors, dead-letter alerts, and operator replay', async () => {
      const { user, task } = await seedUserAndTask('Renew passport');
      const logChunks: string[] = [];
      const sink = new Writable({
        write(chunk: Buffer | string, _enc, cb) {
          logChunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
          cb();
        },
      });
      const logger = createLogger('info', sink);
      const env = buildEnv({ REMINDER_MAX_ATTEMPTS: '2' });

      const reminders = new ReminderRepository();
      const occurrences = new ReminderOccurrenceRepository();
      const tasks = new TaskRepository();
      const users = new UserRepository();
      const deviceTokens = new DeviceTokenRepository();
      const queue = new MongoPollReminderQueueAdapter();

      const secretToken = 'fcm-device-token-secret-xyz-123456';
      await deviceTokens.upsertToken({
        userId: user._id,
        deviceId: 'pixel-9',
        platform: 'android',
        provider: 'fcm',
        token: secretToken,
        tokenHash: sha256Hex(secretToken),
        appVersion: '1.0.0',
        now: new Date(),
      });

      let callCount = 0;
      let mode: 'transient' | 'unregistered' | 'ok' = 'transient';
      const scriptedAdapter: PushDeliveryAdapter = {
        channel: 'fcm',
        sendBatch({ targets, payload }): Promise<PushBatchResult> {
          callCount += 1;
          // Lock-screen privacy: description must never be in payload
          expect(payload.body).toBe('Renew passport');
          expect(JSON.stringify(payload)).not.toContain('998877');

          if (mode === 'transient') {
            return Promise.resolve({
              deliveredDeviceIds: [],
              providerMessageIds: [],
              invalidTokenHashes: [],
              transientError: { code: 'FCM_HTTP_503', message: 'Upstream temporarily unavailable' },
            });
          }
          if (mode === 'unregistered') {
            return Promise.resolve({
              deliveredDeviceIds: [],
              providerMessageIds: [],
              invalidTokenHashes: targets.map((t) => t.tokenHash),
            });
          }
          return Promise.resolve({
            deliveredDeviceIds: targets.map((t) => t.deviceId),
            providerMessageIds: ['projects/demo/messages/1'],
            invalidTokenHashes: [],
          });
        },
      };

      const notifications = new NotificationService(deviceTokens, scriptedAdapter, logger);
      const service = new ReminderService(
        reminders,
        occurrences,
        tasks,
        queue,
        env.REMINDER_MAX_ATTEMPTS,
        logger,
      );

      let clockMs = Date.now();
      const { reminder } = await service.createReminder({
        userId: String(user._id),
        body: {
          taskId: String(task._id),
          scheduledAt: new Date(clockMs - 500),
          timezone: 'UTC',
          repeatRule: 'NONE',
        },
        requestId: 'req-retry-01',
      });

      const occ = await ReminderOccurrenceModel.findOne({ reminderId: reminder.id }).lean().exec();
      const processor = new ReminderProcessor({
        env,
        reminders,
        occurrences,
        tasks,
        users,
        notifications,
        queue,
        logger,
        nowFn: () => new Date(clockMs),
        randomFn: () => 0.5,
      });

      // Attempt 1 -> transient -> retry_wait
      const r1 = await processor.processOccurrence(String(occ!._id));
      expect(r1.action).toBe('retry_scheduled');

      // Attempt 2 (after backoff) -> exhausted -> dead_letter + alert + reminder.status='failed'
      clockMs += 5000;
      const r2 = await processor.processOccurrence(String(occ!._id));
      expect(r2).toEqual({ action: 'dead_letter', errorCode: 'FCM_HTTP_503' });
      expect(callCount).toBe(2);

      const failedRem = await ReminderModel.findById(reminder.id).lean().exec();
      expect(failedRem?.status).toBe('failed');
      expect(failedRem?.lastErrorCode).toBe('FCM_HTTP_503');
      expect(logChunks.join('\n')).toContain('reminder.dead_letter');
      expect(logChunks.join('\n')).not.toContain(secretToken);

      // Operator replay recovers dead_letter and delivers with 'ok' adapter
      mode = 'ok';
      const replayed = await replayDeadLetterOccurrence({
        occurrenceId: String(occ!._id),
        occurrences,
        reminders,
        queue,
        logger,
        now: new Date(clockMs),
      });
      expect(replayed).toBe(true);

      const r3 = await processor.processOccurrence(String(occ!._id));
      expect(r3).toEqual({ action: 'sent', deliveryOutcome: 'push_sent' });

      const finalRem = await ReminderModel.findById(reminder.id).lean().exec();
      expect(finalRem?.status).toBe('sent');

      // Permanent UNREGISTERED token error deactivates device token immediately
      mode = 'unregistered';
      const { reminder: remUnreg } = await service.createReminder({
        userId: String(user._id),
        body: {
          taskId: String(task._id),
          scheduledAt: new Date(clockMs - 100),
          timezone: 'UTC',
          repeatRule: 'NONE',
        },
        requestId: 'req-unreg-01',
      });
      const occUnreg = await ReminderOccurrenceModel.findOne({ reminderId: remUnreg.id })
        .lean()
        .exec();
      const rUnreg = await processor.processOccurrence(String(occUnreg!._id));
      expect(rUnreg).toEqual({ action: 'dead_letter', errorCode: 'ALL_TOKENS_UNREGISTERED' });

      const activeTokensLeft = await DevicePushTokenModel.countDocuments({
        userId: user._id,
        isActive: true,
      }).exec();
      expect(activeTokensLeft).toBe(0);
    });

    it('fences stale occurrences on reschedule/cancel/task-complete and recovers expired leases & pending outbox', async () => {
      const { user, task } = await seedUserAndTask('Submit report');
      const env = buildEnv();
      const logger = createLogger('silent');
      const reminders = new ReminderRepository();
      const occurrences = new ReminderOccurrenceRepository();
      const tasks = new TaskRepository();
      const users = new UserRepository();
      const deviceTokens = new DeviceTokenRepository();
      const capture = new CapturePushDeliveryAdapter();
      const notifications = new NotificationService(deviceTokens, capture, logger);

      // Simulate BullMQ/Redis outage during API write: enqueue returns false -> outboxState remains 'pending'
      let failEnqueue = true;
      const enqueuedIds: string[] = [];
      const mockBullMqPort: ReminderQueuePort = {
        mode: 'bullmq',
        enqueueOccurrence(input) {
          if (failEnqueue) {
            return Promise.resolve(false);
          }
          enqueuedIds.push(input.occurrenceId);
          return Promise.resolve(true);
        },
        removeOccurrenceJobs() {
          return Promise.resolve();
        },
        isReady() {
          return Promise.resolve(!failEnqueue);
        },
        getMetrics() {
          return Promise.resolve({
            mode: 'bullmq',
            connected: !failEnqueue,
            waiting: 0,
            delayed: 0,
            active: 0,
          });
        },
        close() {
          return Promise.resolve();
        },
      };

      const service = new ReminderService(
        reminders,
        occurrences,
        tasks,
        mockBullMqPort,
        env.REMINDER_MAX_ATTEMPTS,
        logger,
      );

      const { reminder } = await service.createReminder({
        userId: String(user._id),
        body: {
          taskId: String(task._id),
          scheduledAt: new Date(Date.now() - 500),
          timezone: 'UTC',
          repeatRule: 'NONE',
        },
        requestId: 'req-outbox-01',
      });

      const staleOccV1 = await ReminderOccurrenceModel.findOne({
        reminderId: reminder.id,
        reminderVersion: 1,
      })
        .lean()
        .exec();
      expect(staleOccV1?.outboxState).toBe('pending');

      // Reschedule reminder (v1 -> v2) before stale job runs
      await service.updateReminder({
        userId: String(user._id),
        reminderId: reminder.id,
        body: {
          version: 1,
          scheduledAt: new Date(Date.now() - 100),
        },
        requestId: 'req-resched-01',
      });

      const processor = new ReminderProcessor({
        env,
        reminders,
        occurrences,
        tasks,
        users,
        notifications,
        queue: mockBullMqPort,
        logger,
      });

      // Even if a stale v1 job arrives at the worker, fencing prevents delivery
      await ReminderOccurrenceModel.updateOne(
        { _id: staleOccV1!._id },
        { $set: { status: 'scheduled' } },
      ).exec();
      const fencedRes = await processor.processOccurrence(String(staleOccV1!._id));
      expect(fencedRes).toEqual({ action: 'fenced_cancelled', reason: 'reminder_rescheduled' });

      // Reconciler recovers outboxState: 'pending' for v2 once queue comes back online
      failEnqueue = false;
      const bullMqEnv = buildEnv({
        REMINDER_QUEUE_MODE: 'bullmq',
        REDIS_URL: 'redis://127.0.0.1:6379',
      });
      const reconciler = new ReconcilerWorker({
        env: bullMqEnv,
        reminders,
        occurrences,
        queue: mockBullMqPort,
        processor,
        logger,
      });
      const sweep1 = await reconciler.runSweep();
      expect(sweep1.outboxRecovered).toBe(1);
      expect(enqueuedIds.length).toBeGreaterThanOrEqual(1);

      // Simulate worker crash holding expired processing lease on v2 occurrence
      const v2Occ = await ReminderOccurrenceModel.findOne({
        reminderId: reminder.id,
        reminderVersion: 2,
      })
        .lean()
        .exec();
      await ReminderOccurrenceModel.updateOne(
        { _id: v2Occ!._id },
        {
          $set: {
            status: 'processing',
            leaseOwner: 'crashed-worker',
            leaseExpiresAt: new Date(Date.now() - 10_000),
            attemptCount: 1,
          },
        },
      ).exec();

      const sweep2 = await reconciler.runSweep();
      expect(sweep2.reclaimedToRetry).toBe(1);

      const reclaimed = await ReminderOccurrenceModel.findById(v2Occ!._id).lean().exec();
      expect(reclaimed?.status).toBe('retry_wait');
      expect(reclaimed?.lastErrorCode).toBe('LEASE_EXPIRED');
    });

    it('starts real worker.ts child process in mongo_poll mode, processes due occurrence, and shuts down cleanly', async () => {
      const { user, task } = await seedUserAndTask('Real Worker Process Task');
      const logger = createLogger('silent');
      const queue = new MongoPollReminderQueueAdapter();
      const service = new ReminderService(
        new ReminderRepository(),
        new ReminderOccurrenceRepository(),
        new TaskRepository(),
        queue,
        3,
        logger,
      );

      const { reminder } = await service.createReminder({
        userId: String(user._id),
        body: {
          taskId: String(task._id),
          scheduledAt: new Date(Date.now() - 250),
          timezone: 'UTC',
          repeatRule: 'NONE',
        },
        requestId: 'req-proc-worker-01',
      });

      const tsxCli = resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
      const workerEntry = resolve(process.cwd(), 'src', 'worker.ts');

      const child = spawn(process.execPath, [tsxCli, workerEntry], {
        env: {
          ...process.env,
          NODE_ENV: 'test',
          MONGODB_URI: testMongoUri!,
          JWT_ACCESS_SECRET: TEST_JWT_SECRET,
          REMINDER_QUEUE_MODE: 'mongo_poll',
          PUSH_DELIVERY_MODE: 'capture',
          REMINDER_POLL_INTERVAL_MS: '250',
          LOG_LEVEL: 'info',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8');
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString('utf8');
      });

      try {
        // Wait for occurrence to be processed by the real worker process
        let sent = false;
        for (let i = 0; i < 60; i += 1) {
          const current = await ReminderModel.findById(reminder.id).lean().exec();
          if (current?.status === 'sent') {
            sent = true;
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
        expect(sent, `worker stdout=${stdout} stderr=${stderr}`).toBe(true);
      } finally {
        child.kill('SIGTERM');
      }

      const exitCode = await new Promise<number | null>((resolveExit) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          resolveExit(null);
        }, 5000);
        child.once('exit', (code) => {
          clearTimeout(timer);
          resolveExit(code);
        });
      });

      expect(stdout).toContain('Reminder worker started and ready');
      expect(exitCode === 0 || exitCode === null).toBe(true);
    }, 25000);

    it('recovers across MongoDB crash boundaries (reminder before occurrence, sent before advancement, task race, slow lease, uncertain provider)', async () => {
      const { user, task } = await seedUserAndTask('Crash Boundary Task');
      const logger = createLogger('silent');
      const env = buildEnv({ REMINDER_LEASE_DURATION_MS: '1000', REMINDER_MAX_ATTEMPTS: '3' });
      const reminders = new ReminderRepository();
      const occurrences = new ReminderOccurrenceRepository();
      const tasks = new TaskRepository();
      const users = new UserRepository();
      const deviceTokens = new DeviceTokenRepository();
      const queue = new MongoPollReminderQueueAdapter();

      await deviceTokens.upsertToken({
        userId: user._id,
        deviceId: 'crash-device-1',
        platform: 'android',
        provider: 'fcm',
        token: 'crash-test-fcm-token-12345',
        tokenHash: sha256Hex('crash-test-fcm-token-12345'),
        appVersion: '1.0.0',
        now: new Date(),
      });

      // Boundary A: Reminder saved BEFORE its first occurrence is persisted
      const dueAt = new Date(Date.now() - 1000);
      const orphanReminder = await reminders.createReminder({
        userId: user._id,
        taskId: task._id,
        scheduledAt: dueAt,
        timezone: 'UTC',
        anchorLocalDateTime: '2026-12-03T12:00',
        repeatRule: 'DAILY',
      });
      expect(await ReminderOccurrenceModel.countDocuments({ reminderId: orphanReminder._id })).toBe(
        0,
      );

      let providerBehavior: 'ok' | 'uncertain_timeout' = 'ok';
      let providerCalls = 0;
      const adapter: PushDeliveryAdapter = {
        channel: 'fcm',
        sendBatch({ targets }) {
          providerCalls += 1;
          if (providerBehavior === 'uncertain_timeout') {
            return Promise.resolve({
              deliveredDeviceIds: [],
              providerMessageIds: [],
              invalidTokenHashes: [],
              transientError: {
                code: 'FCM_NETWORK_ERROR',
                message: 'Socket timeout after request write (uncertain delivery)',
              },
            });
          }
          return Promise.resolve({
            deliveredDeviceIds: targets.map((t) => t.deviceId),
            providerMessageIds: [`msg-${providerCalls}`],
            invalidTokenHashes: [],
          });
        },
      };
      const notifications = new NotificationService(deviceTokens, adapter, logger);
      const processor = new ReminderProcessor({
        env,
        reminders,
        occurrences,
        tasks,
        users,
        notifications,
        queue,
        logger,
        workerId: 'crash-worker-1',
      });
      const reconciler = new ReconcilerWorker({
        env,
        reminders,
        occurrences,
        queue,
        processor,
        logger,
      });

      // Reconciler recovers the missing occurrence and delivers it once in mongo_poll mode
      const sweepA = await reconciler.runSweep();
      expect(sweepA.missingOccurrencesRecovered).toBe(1);
      expect(sweepA.polledProcessed).toBe(1);
      expect(providerCalls).toBe(1);

      const remAfterA = await ReminderModel.findById(orphanReminder._id).lean().exec();
      expect(remAfterA?.version).toBe(2);
      expect(remAfterA?.status).toBe('scheduled');

      // Boundary B: Occurrence marked 'sent' BEFORE recurring reminder advanced
      const v2Occ = await ReminderOccurrenceModel.findOne({
        reminderId: orphanReminder._id,
        reminderVersion: 2,
      })
        .lean()
        .exec();
      expect(v2Occ?.status).toBe('scheduled');

      const claimed = await occurrences.claimLease({
        occurrenceId: v2Occ!._id,
        workerId: 'crashed-before-advance',
        now: new Date(),
        leaseDurationMs: 5000,
        claimWindowEnd: new Date(Date.now() + 86_400_000),
      });
      expect(claimed).not.toBeNull();
      const sentAt = new Date();
      await occurrences.markSent({
        occurrenceId: v2Occ!._id,
        workerId: 'crashed-before-advance',
        sentAt,
        deliveryOutcome: 'push_sent',
        deliveryMetadata: {
          channel: 'fcm',
          attemptedDevices: 1,
          deliveredDevices: 1,
          providerMessageIds: ['msg-crashed-before-adv'],
        },
      });
      // Notice: Reminder is still at version 2! Simulate crash right before advanceRecurringSchedule.
      const sweepB = await reconciler.runSweep();
      expect(sweepB.unadvancedRemindersRecovered).toBe(1);
      // Provider was NOT called again for the already-sent v2 occurrence
      expect(providerCalls).toBe(1);

      const remAfterB = await ReminderModel.findById(orphanReminder._id).lean().exec();
      expect(remAfterB?.version).toBe(3);
      const v3Occ = await ReminderOccurrenceModel.findOne({
        reminderId: orphanReminder._id,
        reminderVersion: 3,
      })
        .lean()
        .exec();
      expect(v3Occ?.status).toBe('scheduled');

      // Boundary C: Uncertain provider timeout -> retry_wait -> same logical occurrence -> succeeds
      providerBehavior = 'uncertain_timeout';
      await ReminderOccurrenceModel.updateOne(
        { _id: v3Occ!._id },
        { $set: { scheduledFor: new Date(Date.now() - 200) } },
      ).exec();
      const rUncertain = await processor.processOccurrence(String(v3Occ!._id));
      expect(rUncertain.action).toBe('retry_scheduled');
      const occAfterTimeout = await ReminderOccurrenceModel.findById(v3Occ!._id).lean().exec();
      expect(occAfterTimeout?.status).toBe('retry_wait');
      expect(occAfterTimeout?.lastErrorCode).toBe('FCM_NETWORK_ERROR');

      // Boundary D: Slow processing loses lease; second worker reclaims, and task completion races before dispatch
      await ReminderOccurrenceModel.updateOne(
        { _id: v3Occ!._id },
        {
          $set: {
            status: 'processing',
            leaseOwner: 'slow-worker',
            leaseExpiresAt: new Date(Date.now() - 500),
          },
        },
      ).exec();
      // Complete task concurrently while slow worker held lease
      await TaskModel.updateOne({ _id: task._id }, { $set: { status: 'completed' } }).exec();

      providerBehavior = 'ok';
      const sweepD = await reconciler.runSweep();
      expect(sweepD.reclaimedToRetry).toBe(1);
      expect(sweepD.polledProcessed).toBe(1);
      // Reconciler's mongo_poll sweep reclaimed and immediately fenced the completed-task occurrence
      const fencedOcc = await ReminderOccurrenceModel.findById(v3Occ!._id).lean().exec();
      expect(fencedOcc?.status).toBe('cancelled');
      expect(fencedOcc?.cancelReason).toBe('task_completed');
      const fencedRem = await ReminderModel.findById(orphanReminder._id).lean().exec();
      expect(fencedRem?.status).toBe('cancelled');
      expect(fencedRem?.cancelReason).toBe('task_completed');
      const duplicateClaim = await processor.processOccurrence(String(v3Occ!._id));
      expect(duplicateClaim).toEqual({ action: 'noop_not_claimable' });
      expect(providerCalls).toBe(2); // 1 initial + 1 uncertain timeout; 0 after task completed
    });
  },
);
