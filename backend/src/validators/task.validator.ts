import { z } from 'zod';
import { TASK_PRIORITIES, TASK_STATUSES } from '../models/Task.model.js';
export { parseIdempotencyKeyHeader, parseOptionalIfMatchVersion } from '../utils/requestHeaders.js';

export const TASK_SORT_OPTIONS = [
  'createdAt_desc',
  'createdAt_asc',
  'dueDate_asc',
  'dueDate_desc',
] as const;
export type TaskSortOption = (typeof TASK_SORT_OPTIONS)[number];

export const TASK_TITLE_MAX = 120;
export const TASK_DESCRIPTION_MAX = 2000;
export const TASK_CATEGORY_MAX = 64;
export const TASK_SEARCH_MAX = 100;
export const TASK_LIST_DEFAULT_LIMIT = 20;
export const TASK_LIST_MAX_LIMIT = 100;

const offsetDateTimeSchema = z
  .string()
  .datetime({
    offset: true,
    message: 'Due date must be an ISO-8601 timestamp with timezone offset',
  })
  .transform((val) => new Date(val));

const requiredOffsetDateTimeSchema = z
  .string({ error: 'Due date and time are required' })
  .datetime({
    offset: true,
    message: 'Due date must be an ISO-8601 timestamp with timezone offset',
  })
  .transform((val) => new Date(val));

const nullableDescriptionSchema = z.union([
  z.null(),
  z
    .string()
    .trim()
    .max(TASK_DESCRIPTION_MAX, `Description must not exceed ${TASK_DESCRIPTION_MAX} characters`)
    .transform((val) => (val.length === 0 ? null : val)),
]);

const nullableCategorySchema = z.union([
  z.null(),
  z
    .string()
    .trim()
    .max(TASK_CATEGORY_MAX, `Category must not exceed ${TASK_CATEGORY_MAX} characters`)
    .transform((val) => (val.length === 0 ? null : val)),
]);

export const taskIdParamsSchema = z
  .object({
    id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid task ID format'),
  })
  .strict();

export const createTaskBodySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title is required')
      .max(TASK_TITLE_MAX, `Title must not exceed ${TASK_TITLE_MAX} characters`),
    description: nullableDescriptionSchema.optional(),
    category: nullableCategorySchema.optional(),
    priority: z.enum(TASK_PRIORITIES).default('medium'),
    dueDate: requiredOffsetDateTimeSchema,
  })
  .strict();

export const updateTaskBodySchema = z
  .object({
    version: z.number().int().min(1, 'Valid expected version is required'),
    title: z
      .string()
      .trim()
      .min(1, 'Title cannot be empty')
      .max(TASK_TITLE_MAX, `Title must not exceed ${TASK_TITLE_MAX} characters`)
      .optional(),
    description: nullableDescriptionSchema.optional(),
    category: nullableCategorySchema.optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    status: z.enum(['pending', 'in_progress']).optional(),
    dueDate: z.union([z.null(), offsetDateTimeSchema]).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasPatchField =
      data.title !== undefined ||
      data.description !== undefined ||
      data.category !== undefined ||
      data.priority !== undefined ||
      data.status !== undefined ||
      data.dueDate !== undefined;

    if (!hasPatchField) {
      ctx.addIssue({
        code: 'custom',
        message: 'At least one mutable field must be provided alongside version',
        path: ['root'],
      });
    }
  });

export const completeTaskBodySchema = z
  .object({
    version: z.number().int().min(1, 'Valid expected version is required'),
  })
  .strict();

export const deleteTaskQuerySchema = z
  .object({
    version: z.coerce.number().int().min(1, 'Version must be a positive integer').optional(),
  })
  .strict();

export const listTasksQuerySchema = z
  .object({
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    category: z
      .string()
      .trim()
      .min(1, 'Category filter cannot be empty')
      .max(TASK_CATEGORY_MAX, `Category filter must not exceed ${TASK_CATEGORY_MAX} characters`)
      .optional(),
    overdue: z.enum(['true', 'false']).optional(),
    search: z
      .string()
      .trim()
      .min(1, 'Search query cannot be empty')
      .max(TASK_SEARCH_MAX, `Search query must not exceed ${TASK_SEARCH_MAX} characters`)
      .optional(),
    sort: z.enum(TASK_SORT_OPTIONS).default('createdAt_desc'),
    limit: z.coerce
      .number()
      .int()
      .min(1, 'Limit must be at least 1')
      .max(TASK_LIST_MAX_LIMIT, `Limit must not exceed ${TASK_LIST_MAX_LIMIT}`)
      .default(TASK_LIST_DEFAULT_LIMIT),
    cursor: z
      .string()
      .trim()
      .min(1, 'Cursor cannot be empty')
      .max(512, 'Cursor is too long')
      .optional(),
    includeSummary: z.enum(['true', 'false']).default('false'),
  })
  .strict();

export type CreateTaskBodyInput = z.infer<typeof createTaskBodySchema>;
export type UpdateTaskBodyInput = z.infer<typeof updateTaskBodySchema>;
export type CompleteTaskBodyInput = z.infer<typeof completeTaskBodySchema>;
export type ListTasksQueryInput = z.infer<typeof listTasksQuerySchema>;
