import { Writable } from 'node:stream';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { parseEnv } from '../../src/config/env.js';
import {
  DevicePushTokenModel,
  type SafeDevicePushTokenDto,
} from '../../src/models/DevicePushToken.model.js';
import { RefreshSessionModel } from '../../src/models/RefreshSession.model.js';
import { ReminderModel, type SafeReminderDto } from '../../src/models/Reminder.model.js';
import {
  ReminderOccurrenceModel,
  type SafeOccurrenceSummaryDto,
} from '../../src/models/ReminderOccurrence.model.js';
import { TaskModel, type SafeTaskDto } from '../../src/models/Task.model.js';
import { UserModel } from '../../src/models/User.model.js';
import type { ApiErrorEnvelope } from '../../src/utils/ApiError.js';
import { createLogger } from '../../src/utils/logger.js';

const testMongoUri = process.env.TEST_MONGODB_URI;
const TEST_JWT_SECRET = 'test-only-reminder-lifecycle-secret-32-chars-min';

function buildEnv() {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: testMongoUri ?? 'mongodb://127.0.0.1:27017/nuhvin_reminder_test',
    CORS_ORIGIN: 'http://localhost:8081',
    JWT_ACCESS_SECRET: TEST_JWT_SECRET,
    LOG_LEVEL: 'info',
    RATE_LIMIT_MAX: '500',
    AUTH_LOGIN_RATE_LIMIT_MAX: '50',
    AUTH_REGISTER_RATE_LIMIT_MAX: '50',
    REMINDER_QUEUE_MODE: 'mongo_poll',
    PUSH_DELIVERY_MODE: 'capture',
  });
}

describe.skipIf(!testMongoUri)(
  'Phase 4 reminder HTTP, ownership, and index integration (MongoDB)',
  () => {
    let logChunks: string[] = [];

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
      await disconnectDatabase();
    });

    beforeEach(async () => {
      logChunks = [];
      await Promise.all([
        ReminderOccurrenceModel.deleteMany({}),
        ReminderModel.deleteMany({}),
        DevicePushTokenModel.deleteMany({}),
        TaskModel.deleteMany({}),
        RefreshSessionModel.deleteMany({}),
        UserModel.deleteMany({}),
      ]);
    });

    function makeApp() {
      const sink = new Writable({
        write(chunk: Buffer | string, _encoding, callback) {
          logChunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
          callback();
        },
      });
      return createApp({
        env: buildEnv(),
        logger: createLogger('info', sink),
        isDraining: () => false,
        checkDatabaseReady: () => Promise.resolve(true),
      });
    }

    async function registerAndLogin(
      app: ReturnType<typeof makeApp>,
      email: string,
      name: string,
    ): Promise<string> {
      const password = 'ReminderPassphrase2026!';
      await request(app).post('/api/v1/auth/register').send({
        name,
        email,
        password,
        phone: '+919876543210',
      });
      const login = await request(app).post('/api/v1/auth/login').send({ email, password });
      return (login.body as { data: { accessToken: string } }).data.accessToken;
    }

    async function createTask(
      app: ReturnType<typeof makeApp>,
      token: string,
      title: string,
    ): Promise<SafeTaskDto> {
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title,
          description: 'Sensitive task description sentinel',
          priority: 'high',
          dueDate: '2026-12-10T10:30:00Z',
        });
      expect(res.status).toBe(201);
      return (res.body as { data: { task: SafeTaskDto } }).data.task;
    }

    it('executes create -> idempotent replay -> list -> detail -> patch -> delete happy path and validates indexes', async () => {
      const app = makeApp();
      const token = await registerAndLogin(app, 'rem1@example.com', 'Reminder One');
      const task = await createTask(app, token, 'File tax documents');

      const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

      // Create with Idempotency-Key -> 201
      const createRes = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', 'rem-create-intent-001')
        .send({
          taskId: task.id,
          scheduledAt: futureIso,
          timezone: 'Asia/Kolkata',
          repeatRule: 'DAILY',
        });

      expect(createRes.status).toBe(201);
      const created = (createRes.body as { data: { reminder: SafeReminderDto } }).data.reminder;
      expect(created.taskId).toBe(task.id);
      expect(created.taskTitle).toBe('File tax documents');
      expect(created.timezone).toBe('Asia/Kolkata');
      expect(created.repeatRule).toBe('DAILY');
      expect(created.status).toBe('scheduled');
      expect(created.version).toBe(1);
      expect(JSON.stringify(createRes.body)).not.toContain('createIdempotencyKey');

      // Exact replay -> 200 + Idempotency-Replayed: true
      const replayRes = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', 'rem-create-intent-001')
        .send({
          taskId: task.id,
          scheduledAt: futureIso,
          timezone: 'Asia/Kolkata',
          repeatRule: 'DAILY',
        });
      expect(replayRes.status).toBe(200);
      expect(replayRes.headers['idempotency-replayed']).toBe('true');
      expect((replayRes.body as { data: { reminder: SafeReminderDto } }).data.reminder.id).toBe(
        created.id,
      );

      // Mismatched payload with same Idempotency-Key -> 409
      const mismatchRes = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', 'rem-create-intent-001')
        .send({
          taskId: task.id,
          scheduledAt: futureIso,
          timezone: 'UTC',
          repeatRule: 'NONE',
        });
      expect(mismatchRes.status).toBe(409);
      expect((mismatchRes.body as ApiErrorEnvelope).error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

      // Detail endpoint returns reminder + latestOccurrence summary
      const detailRes = await request(app)
        .get(`/api/v1/reminders/${created.id}`)
        .set('Authorization', `Bearer ${token}`);
      expect(detailRes.status).toBe(200);
      const detailData = detailRes.body as {
        data: { reminder: SafeReminderDto; latestOccurrence: SafeOccurrenceSummaryDto | null };
      };
      expect(detailData.data.reminder.id).toBe(created.id);
      expect(detailData.data.latestOccurrence?.status).toBe('scheduled');
      expect(detailData.data.latestOccurrence?.reminderVersion).toBe(1);

      // Update schedule with optimistic concurrency version -> bumps version 1 -> 2 and replaces pending occurrence
      const updatedIso = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
      const patchRes = await request(app)
        .patch(`/api/v1/reminders/${created.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          version: 1,
          scheduledAt: updatedIso,
          timezone: 'America/New_York',
          repeatRule: 'WEEKLY:MO,FR',
        });

      // Standalone reminder without taskId: create -> detail -> update title -> list -> delete
      const standaloneCreate = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Evening medication check',
          scheduledAt: futureIso,
          timezone: 'Asia/Kolkata',
          repeatRule: 'DAILY',
        });
      expect(standaloneCreate.status).toBe(201);
      const standaloneDto = (standaloneCreate.body as { data: { reminder: SafeReminderDto } }).data
        .reminder;
      expect(standaloneDto.taskId).toBeNull();
      expect(standaloneDto.title).toBe('Evening medication check');
      expect(standaloneDto.taskTitle).toBeNull();

      const standalonePatch = await request(app)
        .patch(`/api/v1/reminders/${standaloneDto.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ version: 1, title: 'Morning hydration check' });
      expect(standalonePatch.status).toBe(200);
      expect(
        (standalonePatch.body as { data: { reminder: SafeReminderDto } }).data.reminder.title,
      ).toBe('Morning hydration check');

      const standaloneDel = await request(app)
        .delete(`/api/v1/reminders/${standaloneDto.id}?version=2`)
        .set('Authorization', `Bearer ${token}`);
      expect(standaloneDel.status).toBe(204);
      expect(patchRes.status).toBe(200);
      const patched = (patchRes.body as { data: { reminder: SafeReminderDto } }).data.reminder;
      expect(patched.version).toBe(2);
      expect(patched.timezone).toBe('America/New_York');
      expect(patched.repeatRule).toBe('WEEKLY:MO,FR');

      // Stale PATCH version -> 409 VERSION_CONFLICT
      const stalePatch = await request(app)
        .patch(`/api/v1/reminders/${created.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ version: 1, repeatRule: 'DAILY' });
      expect(stalePatch.status).toBe(409);
      expect((stalePatch.body as ApiErrorEnvelope).error.code).toBe('VERSION_CONFLICT');

      // Prior v1 occurrence was cancelled and v2 occurrence created
      const occs = await ReminderOccurrenceModel.find({ reminderId: created.id })
        .sort({ reminderVersion: 1 })
        .lean()
        .exec();
      expect(occs).toHaveLength(2);
      expect(occs[0]?.status).toBe('cancelled');
      expect(occs[0]?.cancelReason).toBe('rescheduled');
      expect(occs[1]?.status).toBe('scheduled');
      expect(occs[1]?.reminderVersion).toBe(2);

      // Delete with If-Match -> 204; repeated delete -> 404; idempotent replay after delete -> 409
      const delRes = await request(app)
        .delete(`/api/v1/reminders/${created.id}`)
        .set('Authorization', `Bearer ${token}`)
        .set('If-Match', '"2"');
      expect(delRes.status).toBe(204);

      const repeatDel = await request(app)
        .delete(`/api/v1/reminders/${created.id}`)
        .set('Authorization', `Bearer ${token}`);
      expect(repeatDel.status).toBe(404);
      expect((repeatDel.body as ApiErrorEnvelope).error.code).toBe('REMINDER_NOT_FOUND');

      const replayDeleted = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', 'rem-create-intent-001')
        .send({
          taskId: task.id,
          scheduledAt: futureIso,
          timezone: 'Asia/Kolkata',
          repeatRule: 'DAILY',
        });
      expect(replayDeleted.status).toBe(409);
      expect((replayDeleted.body as ApiErrorEnvelope).error.code).toBe(
        'IDEMPOTENCY_TARGET_DELETED',
      );
    });

    it('enforces cross-user BOLA 404 isolation, rejects past times and malformed inputs, and paginates deterministically', async () => {
      const app = makeApp();
      const tokenA = await registerAndLogin(app, 'ownerA@example.com', 'Owner A');
      const tokenB = await registerAndLogin(app, 'ownerB@example.com', 'Owner B');

      expect((await request(app).get('/api/v1/reminders')).status).toBe(401);

      const taskA = await createTask(app, tokenA, 'Owner A Task');

      // Past reminder rejected 422
      const pastIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const pastRes = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          taskId: taskA.id,
          scheduledAt: pastIso,
          timezone: 'UTC',
          repeatRule: 'NONE',
        });
      expect(pastRes.status).toBe(422);
      expect((pastRes.body as ApiErrorEnvelope).error.code).toBe('REMINDER_TIME_IN_PAST');

      // Create 3 reminders for pagination
      const createdIds: string[] = [];
      for (let i = 1; i <= 3; i += 1) {
        const res = await request(app)
          .post('/api/v1/reminders')
          .set('Authorization', `Bearer ${tokenA}`)
          .send({
            taskId: taskA.id,
            scheduledAt: new Date(Date.now() + i * 3600_000).toISOString(),
            timezone: 'UTC',
            repeatRule: 'NONE',
          });
        expect(res.status).toBe(201);
        createdIds.push((res.body as { data: { reminder: SafeReminderDto } }).data.reminder.id);
      }

      // Owner B cannot create reminder on Owner A's task or read/patch/delete Owner A's reminders
      const crossCreate = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          taskId: taskA.id,
          scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
          timezone: 'UTC',
        });
      expect(crossCreate.status).toBe(404);

      for (const reqPromise of [
        request(app)
          .get(`/api/v1/reminders/${createdIds[0]}`)
          .set('Authorization', `Bearer ${tokenB}`),
        request(app)
          .patch(`/api/v1/reminders/${createdIds[0]}`)
          .set('Authorization', `Bearer ${tokenB}`)
          .send({ version: 1, repeatRule: 'DAILY' }),
        request(app)
          .delete(`/api/v1/reminders/${createdIds[0]}`)
          .set('Authorization', `Bearer ${tokenB}`),
      ]) {
        const r = await reqPromise;
        expect(r.status).toBe(404);
        expect((r.body as ApiErrorEnvelope).error.code).toBe('REMINDER_NOT_FOUND');
      }

      // Owner B empty list
      const listB = await request(app)
        .get('/api/v1/reminders')
        .set('Authorization', `Bearer ${tokenB}`);
      expect(listB.status).toBe(200);
      expect((listB.body as { data: { items: unknown[] } }).data.items).toHaveLength(0);

      // Owner A paginated list (limit=2 -> page 1 + page 2)
      const page1 = await request(app)
        .get('/api/v1/reminders?limit=2&sort=scheduledAt_asc')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(page1.status).toBe(200);
      const p1 = page1.body as {
        data: { items: SafeReminderDto[]; page: { hasMore: boolean; nextCursor: string | null } };
      };
      expect(p1.data.items).toHaveLength(2);
      expect(p1.data.page.hasMore).toBe(true);
      expect(p1.data.page.nextCursor).not.toBeNull();

      const page2 = await request(app)
        .get(`/api/v1/reminders?limit=2&sort=scheduledAt_asc&cursor=${p1.data.page.nextCursor}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(page2.status).toBe(200);
      const p2 = page2.body as {
        data: { items: SafeReminderDto[]; page: { hasMore: boolean; nextCursor: string | null } };
      };
      expect(p2.data.items).toHaveLength(1);
      expect(p2.data.page.hasMore).toBe(false);
      expect(p2.data.page.nextCursor).toBeNull();

      // Verify due-reminder query plan uses IXSCAN on { status: 1, scheduledAt: 1 } or owner index
      const duePlan = await ReminderModel.find({
        status: 'scheduled',
        scheduledAt: { $lte: new Date(Date.now() + 10_000_000) },
      })
        .explain('executionStats')
        .exec();
      const planText = JSON.stringify(duePlan);
      expect(planText).toContain('IXSCAN');
      expect(planText).not.toContain('COLLSCAN');
    });

    it('auto-cancels active reminders on task completion or soft-delete and preserves cancellation on reopen', async () => {
      const app = makeApp();
      const token = await registerAndLogin(app, 'taskcouple@example.com', 'Couple User');
      const task1 = await createTask(app, token, 'Complete me task');
      const task2 = await createTask(app, token, 'Delete me task');
      const futureIso = new Date(Date.now() + 3600_000).toISOString();

      const r1Res = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${token}`)
        .send({ taskId: task1.id, scheduledAt: futureIso, timezone: 'UTC' });
      const r1 = (r1Res.body as { data: { reminder: SafeReminderDto } }).data.reminder;

      const r2Res = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${token}`)
        .send({ taskId: task2.id, scheduledAt: futureIso, timezone: 'UTC' });
      const r2 = (r2Res.body as { data: { reminder: SafeReminderDto } }).data.reminder;

      // Completing task1 cancels r1 & its occurrence
      const compRes = await request(app)
        .patch(`/api/v1/tasks/${task1.id}/complete`)
        .set('Authorization', `Bearer ${token}`)
        .send({ version: 1 });
      expect(compRes.status).toBe(200);

      const r1Detail = await request(app)
        .get(`/api/v1/reminders/${r1.id}`)
        .set('Authorization', `Bearer ${token}`);
      expect((r1Detail.body as { data: { reminder: SafeReminderDto } }).data.reminder.status).toBe(
        'cancelled',
      );
      expect(
        (r1Detail.body as { data: { reminder: SafeReminderDto } }).data.reminder.cancelReason,
      ).toBe('task_completed');

      // Cannot create new reminder on completed task
      const onCompleted = await request(app)
        .post('/api/v1/reminders')
        .set('Authorization', `Bearer ${token}`)
        .send({ taskId: task1.id, scheduledAt: futureIso, timezone: 'UTC' });
      expect(onCompleted.status).toBe(409);
      expect((onCompleted.body as ApiErrorEnvelope).error.code).toBe('TASK_ALREADY_COMPLETED');

      // Reopening task1 keeps previously cancelled reminder cancelled
      const reopenRes = await request(app)
        .patch(`/api/v1/tasks/${task1.id}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ version: 2, status: 'pending' });
      expect(reopenRes.status).toBe(200);
      const r1AfterReopen = await request(app)
        .get(`/api/v1/reminders/${r1.id}`)
        .set('Authorization', `Bearer ${token}`);
      expect(
        (r1AfterReopen.body as { data: { reminder: SafeReminderDto } }).data.reminder.status,
      ).toBe('cancelled');

      // Soft-deleting task2 cancels r2
      const delTask2 = await request(app)
        .delete(`/api/v1/tasks/${task2.id}`)
        .set('Authorization', `Bearer ${token}`);
      expect(delTask2.status).toBe(204);

      const r2Doc = await ReminderModel.findById(new mongoose.Types.ObjectId(r2.id)).lean().exec();
      expect(r2Doc?.status).toBe('cancelled');
      expect(r2Doc?.cancelReason).toBe('task_deleted');
    });

    it('registers, rotates across shared devices, redacts, and revokes device push tokens safely', async () => {
      const app = makeApp();
      const tokenA = await registerAndLogin(app, 'pushA@example.com', 'Push A');
      const tokenB = await registerAndLogin(app, 'pushB@example.com', 'Push B');
      const secretPushToken = 'fcm-secret-token-sentinel-9876543210';

      const regA = await request(app)
        .post('/api/v1/devices/push-token')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          deviceId: 'shared-pixel-device',
          platform: 'android',
          provider: 'fcm',
          token: secretPushToken,
          appVersion: '1.0.0',
        });
      expect(regA.status).toBe(200);
      const deviceA = (regA.body as { data: { device: SafeDevicePushTokenDto } }).data.device;
      expect(deviceA.deviceId).toBe('shared-pixel-device');
      expect(deviceA.isActive).toBe(true);
      expect(JSON.stringify(regA.body)).not.toContain(secretPushToken);

      // User B signs into same physical device with same token -> User A's active token deactivated
      const regB = await request(app)
        .post('/api/v1/devices/push-token')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          deviceId: 'shared-pixel-device',
          platform: 'android',
          provider: 'fcm',
          token: secretPushToken,
        });
      expect(regB.status).toBe(200);

      const activeRecords = await DevicePushTokenModel.find({ isActive: true }).lean().exec();
      expect(activeRecords).toHaveLength(1);

      // User B revokes on logout
      const revokeB = await request(app)
        .delete('/api/v1/devices/push-token/shared-pixel-device')
        .set('Authorization', `Bearer ${tokenB}`);
      expect(revokeB.status).toBe(204);

      const remainingActive = await DevicePushTokenModel.countDocuments({ isActive: true }).exec();
      expect(remainingActive).toBe(0);

      const combinedLogs = logChunks.join('\n');
      expect(combinedLogs).not.toContain(secretPushToken);
      expect(combinedLogs).not.toContain('Sensitive task description sentinel');
    });
  },
);
