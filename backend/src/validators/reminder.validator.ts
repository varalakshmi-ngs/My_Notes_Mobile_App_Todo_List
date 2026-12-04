import { z } from 'zod';
import { REMINDER_STATUSES } from '../models/Reminder.model.js';
import { isValidIanaTimezone, parseAndNormalizeRepeatRule } from '../utils/recurrence.js';
export { parseIdempotencyKeyHeader, parseOptionalIfMatchVersion } from '../utils/requestHeaders.js';

export const REMINDER_SORT_OPTIONS = [
  'scheduledAt_asc',
  'scheduledAt_desc',
  'createdAt_desc',
] as const;
export type ReminderSortOption = (typeof REMINDER_SORT_OPTIONS)[number];

export const REMINDER_LIST_DEFAULT_LIMIT = 20;
export const REMINDER_LIST_MAX_LIMIT = 100;

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

const offsetDateTimeSchema = z
  .string()
  .datetime({
    offset: true,
    message: 'scheduledAt must be an ISO-8601 timestamp with timezone offset',
  })
  .transform((val) => new Date(val));

const timezoneSchema = z
  .string()
  .trim()
  .min(1, 'Timezone is required')
  .max(64, 'Timezone must not exceed 64 characters')
  .refine((tz) => isValidIanaTimezone(tz), {
    message: 'Timezone must be a valid IANA timezone identifier (e.g. Asia/Kolkata)',
  });

const repeatRuleSchema = z
  .string()
  .trim()
  .min(1, 'Repeat rule cannot be empty')
  .max(32, 'Repeat rule must not exceed 32 characters')
  .transform((val, ctx) => {
    const parsed = parseAndNormalizeRepeatRule(val);
    if (parsed === null) {
      ctx.addIssue({
        code: 'custom',
        message: 'Repeat rule must be NONE, DAILY, WEEKLY, WEEKLY:MO..SU, MONTHLY, or YEARLY',
      });
      return z.NEVER;
    }
    return parsed.canonical;
  });

const reminderTitleSchema = z.union([
  z.null(),
  z
    .string()
    .trim()
    .min(1, 'Reminder title cannot be empty')
    .max(120, 'Reminder title must not exceed 120 characters')
    .transform((val) => (val.length === 0 ? null : val)),
]);

export const reminderIdParamsSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const createReminderBodySchema = z
  .object({
    taskId: z.union([z.null(), objectIdSchema]).optional(),
    title: reminderTitleSchema.optional(),
    scheduledAt: offsetDateTimeSchema,
    timezone: timezoneSchema,
    repeatRule: repeatRuleSchema.default('NONE'),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasTask = data.taskId !== undefined && data.taskId !== null;
    const hasTitle = typeof data.title === 'string' && data.title.trim().length > 0;
    if (!hasTask && !hasTitle) {
      ctx.addIssue({
        code: 'custom',
        path: ['title'],
        message: 'Provide a reminder title or select a task to link',
      });
    }
  });

export const updateReminderBodySchema = z
  .object({
    version: z.number().int().min(1, 'Valid expected version is required'),
    title: reminderTitleSchema.optional(),
    scheduledAt: offsetDateTimeSchema.optional(),
    timezone: timezoneSchema.optional(),
    repeatRule: repeatRuleSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.title === undefined &&
      data.scheduledAt === undefined &&
      data.timezone === undefined &&
      data.repeatRule === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        message:
          'At least one mutable field (title, scheduledAt, timezone, repeatRule) is required',
        path: ['root'],
      });
    }
  });

export const deleteReminderQuerySchema = z
  .object({
    version: z.coerce.number().int().min(1, 'Version must be a positive integer').optional(),
  })
  .strict();

export const listRemindersQuerySchema = z
  .object({
    taskId: objectIdSchema.optional(),
    status: z.enum(REMINDER_STATUSES).optional(),
    from: offsetDateTimeSchema.optional(),
    to: offsetDateTimeSchema.optional(),
    sort: z.enum(REMINDER_SORT_OPTIONS).default('scheduledAt_asc'),
    limit: z.coerce
      .number()
      .int()
      .min(1, 'Limit must be at least 1')
      .max(REMINDER_LIST_MAX_LIMIT, `Limit must not exceed ${REMINDER_LIST_MAX_LIMIT}`)
      .default(REMINDER_LIST_DEFAULT_LIMIT),
    cursor: z
      .string()
      .trim()
      .min(1, 'Cursor cannot be empty')
      .max(512, 'Cursor is too long')
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.from !== undefined && data.to !== undefined && data.from > data.to) {
      ctx.addIssue({
        code: 'custom',
        message: 'from timestamp must be before or equal to to timestamp',
        path: ['from'],
      });
    }
  });

export type CreateReminderBodyInput = z.infer<typeof createReminderBodySchema>;
export type UpdateReminderBodyInput = z.infer<typeof updateReminderBodySchema>;
export type ListRemindersQueryInput = z.infer<typeof listRemindersQuerySchema>;
