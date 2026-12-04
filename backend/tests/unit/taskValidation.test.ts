import { describe, expect, it } from 'vitest';
import {
  createTaskBodySchema,
  listTasksQuerySchema,
  parseIdempotencyKeyHeader,
  parseOptionalIfMatchVersion,
  taskIdParamsSchema,
  updateTaskBodySchema,
} from '../../src/validators/task.validator.js';

describe('Phase 3 task validators', () => {
  it('validates create payloads, offset-aware dates, and rejects protected/unknown fields', () => {
    const valid = createTaskBodySchema.safeParse({
      title: '  Ship Phase 3  ',
      description: '   ',
      category: 'Engineering',
      priority: 'high',
      dueDate: '2026-12-10T10:30:00+05:30',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.title).toBe('Ship Phase 3');
      expect(valid.data.description).toBeNull();
      expect(valid.data.dueDate?.toISOString()).toBe('2026-12-10T05:00:00.000Z');
    }

    // Reject missing or null dueDate on create
    expect(
      createTaskBodySchema.safeParse({
        title: 'Missing Due Date Task',
      }).success,
    ).toBe(false);
    expect(
      createTaskBodySchema.safeParse({
        title: 'Null Due Date Task',
        dueDate: null,
      }).success,
    ).toBe(false);

    // Reject missing timezone offset
    expect(
      createTaskBodySchema.safeParse({
        title: 'Task',
        dueDate: '2026-12-10T10:30:00',
      }).success,
    ).toBe(false);

    // Reject client-supplied userId / version / completedAt / status
    expect(
      createTaskBodySchema.safeParse({
        title: 'Task',
        dueDate: '2026-12-10T10:30:00Z',
        userId: '507f1f77bcf86cd799439011',
      }).success,
    ).toBe(false);

    expect(
      createTaskBodySchema.safeParse({
        title: 'Task',
        dueDate: '2026-12-10T10:30:00Z',
        version: 9,
      }).success,
    ).toBe(false);

    // Reject title > 120 chars
    expect(
      createTaskBodySchema.safeParse({
        title: 'a'.repeat(121),
        dueDate: '2026-12-10T10:30:00Z',
      }).success,
    ).toBe(false);
  });

  it('rejects empty PATCH bodies and validates versioned updates (including legacy null dueDate)', () => {
    expect(updateTaskBodySchema.safeParse({ version: 1 }).success).toBe(false);
    expect(updateTaskBodySchema.safeParse({ version: 1, status: 'completed' }).success).toBe(false);
    expect(
      updateTaskBodySchema.safeParse({ version: 2, status: 'in_progress', dueDate: null }).success,
    ).toBe(true);
    expect(
      updateTaskBodySchema.safeParse({ version: 1, title: 'Legacy edit without dueDate' }).success,
    ).toBe(true);
  });

  it('validates task IDs, list query limits, and idempotency/If-Match headers', () => {
    expect(taskIdParamsSchema.safeParse({ id: 'not-an-objectid' }).success).toBe(false);
    expect(taskIdParamsSchema.safeParse({ id: '674f00000000000000000101' }).success).toBe(true);

    expect(listTasksQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(listTasksQuerySchema.safeParse({ sort: 'random_field' }).success).toBe(false);

    expect(parseIdempotencyKeyHeader('create-key-001')).toBe('create-key-001');
    expect(() => parseIdempotencyKeyHeader('short')).toThrow();
    expect(parseOptionalIfMatchVersion('"3"')).toBe(3);
    expect(() => parseOptionalIfMatchVersion('abc')).toThrow();
  });
});
