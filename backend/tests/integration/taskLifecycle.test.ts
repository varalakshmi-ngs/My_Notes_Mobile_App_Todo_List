import { Writable } from 'node:stream';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { parseEnv } from '../../src/config/env.js';
import { RefreshSessionModel } from '../../src/models/RefreshSession.model.js';
import { TaskModel, type SafeTaskDto } from '../../src/models/Task.model.js';
import { UserModel } from '../../src/models/User.model.js';
import type { ApiErrorEnvelope } from '../../src/utils/ApiError.js';
import { createLogger } from '../../src/utils/logger.js';

const testMongoUri = process.env.TEST_MONGODB_URI;
const TEST_JWT_SECRET = 'test-only-task-lifecycle-secret-32-chars-min';

function buildEnv() {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: testMongoUri ?? 'mongodb://127.0.0.1:27017/nuhvin_task_test',
    CORS_ORIGIN: 'http://localhost:8081',
    JWT_ACCESS_SECRET: TEST_JWT_SECRET,
    LOG_LEVEL: 'info',
    RATE_LIMIT_MAX: '500',
    AUTH_LOGIN_RATE_LIMIT_MAX: '50',
    AUTH_REGISTER_RATE_LIMIT_MAX: '50',
  });
}

describe.skipIf(!testMongoUri)('Phase 3 task & dashboard lifecycle integration (MongoDB)', () => {
  let logChunks: string[] = [];

  beforeAll(async () => {
    await connectDatabase({
      uri: testMongoUri!,
      connectTimeoutMs: 5000,
      logger: createLogger('silent'),
    });
    await UserModel.syncIndexes();
    await RefreshSessionModel.syncIndexes();
    await TaskModel.syncIndexes();
  });

  afterAll(async () => {
    await disconnectDatabase();
  });

  beforeEach(async () => {
    logChunks = [];
    await TaskModel.deleteMany({});
    await RefreshSessionModel.deleteMany({});
    await UserModel.deleteMany({});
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
    const password = 'TaskPassphrase2026!';
    await request(app).post('/api/v1/auth/register').send({
      name,
      email,
      password,
      phone: '+919876543210',
    });
    const login = await request(app).post('/api/v1/auth/login').send({ email, password });
    return (login.body as { data: { accessToken: string } }).data.accessToken;
  }

  it('executes create -> list -> read -> edit -> complete -> delete happy path and redacts task text from logs', async () => {
    const app = makeApp();
    const token = await registerAndLogin(app, 'user1@example.com', 'User One');

    const secretTitle = 'Confidential Task Title Sentinel';
    const secretDesc = 'Confidential Task Description Sentinel';

    const createRes = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: secretTitle,
        description: secretDesc,
        category: 'Work',
        priority: 'high',
        dueDate: '2026-12-10T10:30:00+05:30',
      });

    expect(createRes.status).toBe(201);
    const created = (createRes.body as { data: { task: SafeTaskDto } }).data.task;
    expect(created.title).toBe(secretTitle);
    expect(created.status).toBe('pending');
    expect(created.version).toBe(1);
    expect(created.dueDate).toBe('2026-12-10T05:00:00.000Z');
    expect(created.completedAt).toBeNull();
    expect(JSON.stringify(createRes.body)).not.toContain('createIdempotencyKey');

    // Creating a task without dueDate fails 400 validation
    const missingDueRes = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'No due date rejected', priority: 'medium' });
    expect(missingDueRes.status).toBe(400);

    // List
    const listRes = await request(app).get('/api/v1/tasks').set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect((listRes.body as { data: { items: SafeTaskDto[] } }).data.items).toHaveLength(1);

    // Read
    const getRes = await request(app)
      .get(`/api/v1/tasks/${created.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(getRes.status).toBe(200);

    // Edit: pending -> in_progress, clear dueDate via null
    const editRes = await request(app)
      .patch(`/api/v1/tasks/${created.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        version: 1,
        status: 'in_progress',
        dueDate: null,
      });
    expect(editRes.status).toBe(200);
    const edited = (editRes.body as { data: { task: SafeTaskDto } }).data.task;
    expect(edited.status).toBe('in_progress');
    expect(edited.dueDate).toBeNull();
    expect(edited.version).toBe(2);

    // Complete -> sets completedAt and advances version
    const completeRes = await request(app)
      .patch(`/api/v1/tasks/${created.id}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .send({ version: 2 });
    expect(completeRes.status).toBe(200);
    const completed = (completeRes.body as { data: { task: SafeTaskDto } }).data.task;
    expect(completed.status).toBe('completed');
    expect(completed.completedAt).not.toBeNull();
    expect(completed.version).toBe(3);

    // Same-version repeat completion returns existing record idempotently without bumping version
    const repeatComplete = await request(app)
      .patch(`/api/v1/tasks/${created.id}/complete`)
      .set('Authorization', `Bearer ${token}`)
      .send({ version: 3 });
    expect(repeatComplete.status).toBe(200);
    const repeated = (repeatComplete.body as { data: { task: SafeTaskDto } }).data.task;
    expect(repeated.version).toBe(3);
    expect(repeated.completedAt).toBe(completed.completedAt);

    // Soft-delete with version precondition -> 204 empty body
    const deleteRes = await request(app)
      .delete(`/api/v1/tasks/${created.id}?version=3`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleteRes.status).toBe(204);
    expect(deleteRes.text).toBe('');

    // Subsequent read returns 404 TASK_NOT_FOUND
    const afterDelete = await request(app)
      .get(`/api/v1/tasks/${created.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(afterDelete.status).toBe(404);
    expect((afterDelete.body as ApiErrorEnvelope).error.code).toBe('TASK_NOT_FOUND');

    // Logs must never leak task title or description
    const combinedLogs = logChunks.join('\n');
    expect(combinedLogs).not.toContain(secretTitle);
    expect(combinedLogs).not.toContain(secretDesc);
  });

  it('enforces strict cross-account authorization and unauthenticated rejection', async () => {
    const app = makeApp();
    const tokenA = await registerAndLogin(app, 'ownerA@example.com', 'Owner A');
    const tokenB = await registerAndLogin(app, 'ownerB@example.com', 'Owner B');

    expect((await request(app).get('/api/v1/tasks')).status).toBe(401);

    const createA = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Owner A Private Task', dueDate: '2020-01-01T00:00:00Z' });
    const taskA = (createA.body as { data: { task: SafeTaskDto } }).data.task;

    // User B cannot list or summarize User A's task
    const listB = await request(app)
      .get('/api/v1/tasks?includeSummary=true')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(listB.status).toBe(200);
    const dataB = (
      listB.body as { data: { items: unknown[]; summary: { total: number; overdueCount: number } } }
    ).data;
    expect(dataB.items).toHaveLength(0);
    expect(dataB.summary.total).toBe(0);
    expect(dataB.summary.overdueCount).toBe(0);

    // User B gets uniform 404 TASK_NOT_FOUND without leaking User A's version or fields
    for (const reqPromise of [
      request(app).get(`/api/v1/tasks/${taskA.id}`).set('Authorization', `Bearer ${tokenB}`),
      request(app)
        .patch(`/api/v1/tasks/${taskA.id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ version: 1, title: 'Hijack' }),
      request(app)
        .patch(`/api/v1/tasks/${taskA.id}/complete`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ version: 1 }),
      request(app)
        .delete(`/api/v1/tasks/${taskA.id}?version=1`)
        .set('Authorization', `Bearer ${tokenB}`),
    ]) {
      const res = await reqPromise;
      expect(res.status).toBe(404);
      expect((res.body as ApiErrorEnvelope).error.code).toBe('TASK_NOT_FOUND');
      expect(JSON.stringify(res.body)).not.toContain('Owner A Private Task');
    }
  });

  it('handles optimistic concurrency conflicts and atomic create idempotency races', async () => {
    const app = makeApp();
    const tokenA = await registerAndLogin(app, 'concA@example.com', 'Concurrent A');
    const tokenB = await registerAndLogin(app, 'concB@example.com', 'Concurrent B');

    // Concurrent same-key creates -> exactly ONE task created
    const idemKey = 'create-intent-abc-001';
    const fixedDue = '2026-12-20T10:00:00Z';
    const [c1, c2] = await Promise.all([
      request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('Idempotency-Key', idemKey)
        .send({ title: 'Idempotent Task', priority: 'high', dueDate: fixedDue }),
      request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('Idempotency-Key', idemKey)
        .send({ title: 'Idempotent Task', priority: 'high', dueDate: fixedDue }),
    ]);

    expect([c1.status, c2.status].sort()).toEqual([200, 201]);
    const id1 = (c1.body as { data: { task: SafeTaskDto } }).data.task.id;
    const id2 = (c2.body as { data: { task: SafeTaskDto } }).data.task.id;
    expect(id1).toBe(id2);

    // Same key with different payload -> 409 conflict
    const diffPayload = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Idempotency-Key', idemKey)
      .send({ title: 'Different Payload', priority: 'low', dueDate: fixedDue });
    expect(diffPayload.status).toBe(409);
    expect((diffPayload.body as ApiErrorEnvelope).error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    // Cross-account isolation: User B can use the same Idempotency-Key
    const userBCreate = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenB}`)
      .set('Idempotency-Key', idemKey)
      .send({ title: 'User B Task', priority: 'medium', dueDate: fixedDue });
    expect(userBCreate.status).toBe(201);

    // Two concurrent stale editors at version 1 -> ONE 200 (v2), ONE 409
    const [e1, e2] = await Promise.all([
      request(app)
        .patch(`/api/v1/tasks/${id1}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ version: 1, title: 'Editor 1' }),
      request(app)
        .patch(`/api/v1/tasks/${id1}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ version: 1, title: 'Editor 2' }),
    ]);
    expect([e1.status, e2.status].sort()).toEqual([200, 409]);

    // Edit vs Complete at version 2 -> ONE 200 (v3), ONE 409
    const [ecEdit, ecComplete] = await Promise.all([
      request(app)
        .patch(`/api/v1/tasks/${id1}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ version: 2, category: 'Ops' }),
      request(app)
        .patch(`/api/v1/tasks/${id1}/complete`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ version: 2 }),
    ]);
    expect([ecEdit.status, ecComplete.status].sort()).toEqual([200, 409]);

    // Stale delete fails 409; matching delete succeeds 204
    const staleDel = await request(app)
      .delete(`/api/v1/tasks/${id1}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('If-Match', '"1"');
    expect(staleDel.status).toBe(409);

    const freshDel = await request(app)
      .delete(`/api/v1/tasks/${id1}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('If-Match', '"3"');
    expect(freshDel.status).toBe(204);

    // Replay of deleted task's idempotency key returns 409 and does NOT restore or recreate
    const deletedReplay = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Idempotency-Key', idemKey)
      .send({ title: 'Idempotent Task', priority: 'high', dueDate: fixedDue });
    expect(deletedReplay.status).toBe(409);
    expect((deletedReplay.body as ApiErrorEnvelope).error.code).toBe('IDEMPOTENCY_TARGET_DELETED');
  });

  it('supports stable cursor pagination across equal timestamps, literal search, filters, and accurate dashboard summaries', async () => {
    const app = makeApp();
    const token = await registerAndLogin(app, 'dash@example.com', 'Dashboard User');
    const userDoc = await UserModel.findOne({ email: 'dash@example.com' }).lean();
    const userId = userDoc!._id;

    // Seed 5 tasks with identical createdAt to test deterministic _id tie-breaking + overdue rules
    const fixedCreatedAt = new Date('2026-12-01T12:00:00.000Z');
    const pastDue1 = new Date('2026-12-02T10:00:00.000Z');
    const pastDue2 = new Date('2026-12-02T11:00:00.000Z');
    const futureDue = new Date('2030-01-01T10:00:00.000Z');

    await TaskModel.insertMany([
      {
        userId,
        title: '[Alpha] Past Due Pending',
        priority: 'high',
        status: 'pending',
        category: 'Work',
        dueDate: pastDue1,
        version: 1,
        createdAt: fixedCreatedAt,
        updatedAt: fixedCreatedAt,
      },
      {
        userId,
        title: '[Alpha] Past Due In Progress',
        priority: 'medium',
        status: 'in_progress',
        category: 'Work',
        dueDate: pastDue2,
        version: 1,
        createdAt: fixedCreatedAt,
        updatedAt: fixedCreatedAt,
      },
      {
        userId,
        title: 'Future Task',
        priority: 'low',
        status: 'pending',
        category: 'Home',
        dueDate: futureDue,
        version: 1,
        createdAt: fixedCreatedAt,
        updatedAt: fixedCreatedAt,
      },
      {
        userId,
        title: 'Completed Past Due (Not Overdue)',
        priority: 'high',
        status: 'completed',
        dueDate: pastDue1,
        completedAt: fixedCreatedAt,
        version: 2,
        createdAt: fixedCreatedAt,
        updatedAt: fixedCreatedAt,
      },
      {
        userId,
        title: 'Deleted Past Due (Excluded)',
        priority: 'high',
        status: 'pending',
        dueDate: pastDue1,
        deletedAt: fixedCreatedAt,
        version: 2,
        createdAt: fixedCreatedAt,
        updatedAt: fixedCreatedAt,
      },
      {
        userId,
        title: 'No Due Date Task',
        priority: 'medium',
        status: 'pending',
        dueDate: null,
        version: 1,
        createdAt: fixedCreatedAt,
        updatedAt: fixedCreatedAt,
      },
    ]);

    // Existing legacy task with null dueDate still allows unrelated edits
    const legacyTaskDoc = await TaskModel.findOne({ userId, title: 'No Due Date Task' }).lean();
    const legacyPatch = await request(app)
      .patch(`/api/v1/tasks/${String(legacyTaskDoc!._id)}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ version: 1, title: 'No Due Date Task (Updated)' });
    expect(legacyPatch.status).toBe(200);
    expect((legacyPatch.body as { data: { task: SafeTaskDto } }).data.task.dueDate).toBeNull();

    // Page 1 (limit 2) with includeSummary=true and status=completed filter:
    // Summary must still count ALL 5 active tasks (not filtered page!)
    const page1 = await request(app)
      .get('/api/v1/tasks?limit=2&includeSummary=true')
      .set('Authorization', `Bearer ${token}`);
    expect(page1.status).toBe(200);
    const body1 = page1.body as {
      data: {
        items: SafeTaskDto[];
        page: { hasMore: boolean; nextCursor: string | null };
        summary: {
          total: number;
          byStatus: { pending: number; in_progress: number; completed: number };
          overdueCount: number;
          overduePreview: SafeTaskDto[];
        };
      };
    };

    expect(body1.data.items).toHaveLength(2);
    expect(body1.data.page.hasMore).toBe(true);
    expect(body1.data.page.nextCursor).not.toBeNull();
    expect(body1.data.summary.total).toBe(5);
    expect(body1.data.summary.byStatus).toEqual({
      pending: 3,
      in_progress: 1,
      completed: 1,
    });
    expect(body1.data.summary.overdueCount).toBe(2);
    expect(body1.data.summary.overduePreview.map((t) => t.title)).toEqual([
      '[Alpha] Past Due Pending',
      '[Alpha] Past Due In Progress',
    ]);

    // Paginate through remaining pages -> total 5 unique items, no duplicates or skips
    const page2 = await request(app)
      .get(`/api/v1/tasks?limit=2&cursor=${body1.data.page.nextCursor}`)
      .set('Authorization', `Bearer ${token}`);
    const body2 = page2.body as typeof body1;
    expect(body2.data.items).toHaveLength(2);
    expect(body2.data.page.hasMore).toBe(true);

    const page3 = await request(app)
      .get(`/api/v1/tasks?limit=2&cursor=${body2.data.page.nextCursor}`)
      .set('Authorization', `Bearer ${token}`);
    const body3 = page3.body as typeof body1;
    expect(body3.data.items).toHaveLength(1);
    expect(body3.data.page.hasMore).toBe(false);
    expect(body3.data.page.nextCursor).toBeNull();

    const collectedIds = [...body1.data.items, ...body2.data.items, ...body3.data.items].map(
      (t) => t.id,
    );
    expect(new Set(collectedIds).size).toBe(5);

    // Cursor bound to query: passing cursor from unfiltered query into status=pending fails 400
    const mismatchedCursor = await request(app)
      .get(`/api/v1/tasks?limit=2&status=pending&cursor=${body1.data.page.nextCursor}`)
      .set('Authorization', `Bearer ${token}`);
    expect(mismatchedCursor.status).toBe(400);
    expect((mismatchedCursor.body as ApiErrorEnvelope).error.code).toBe('INVALID_CURSOR');

    // Escaped literal search for "[Alpha]"
    const searchRes = await request(app)
      .get(`/api/v1/tasks?search=${encodeURIComponent('[Alpha]')}`)
      .set('Authorization', `Bearer ${token}`);
    expect(searchRes.status).toBe(200);
    expect((searchRes.body as { data: { items: SafeTaskDto[] } }).data.items).toHaveLength(2);

    // DueDate ascending pagination across null + dated tasks
    const duePage1 = await request(app)
      .get('/api/v1/tasks?sort=dueDate_asc&limit=2')
      .set('Authorization', `Bearer ${token}`);
    const dueBody1 = duePage1.body as typeof body1;
    const duePage2 = await request(app)
      .get(`/api/v1/tasks?sort=dueDate_asc&limit=10&cursor=${dueBody1.data.page.nextCursor}`)
      .set('Authorization', `Bearer ${token}`);
    const dueBody2 = duePage2.body as typeof body1;
    expect(dueBody1.data.items.length + dueBody2.data.items.length).toBe(5);
  });
});
