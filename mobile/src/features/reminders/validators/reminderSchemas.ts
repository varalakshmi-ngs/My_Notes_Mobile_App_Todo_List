import { z } from 'zod';
import {
  combineZoneDateAndTime,
  isValidIanaTimezone,
} from '../../../shared/utils/dateTime';

const WEEKDAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;

export function isValidRepeatRuleString(raw: string): boolean {
  const upper = raw.trim().toUpperCase();
  if (
    upper === 'NONE' ||
    upper === 'DAILY' ||
    upper === 'WEEKLY' ||
    upper === 'MONTHLY' ||
    upper === 'YEARLY'
  ) {
    return true;
  }
  if (upper.startsWith('WEEKLY:')) {
    const parts = upper.slice('WEEKLY:'.length).split(',');
    return (
      parts.length > 0 &&
      parts.every(p =>
        WEEKDAY_CODES.includes(p as (typeof WEEKDAY_CODES)[number]),
      )
    );
  }
  return false;
}

export const REMINDER_TITLE_MAX = 120;

export const reminderFormSchema = z
  .object({
    linkMode: z.enum(['standalone', 'task']),
    taskId: z.string(),
    title: z
      .string()
      .trim()
      .max(
        REMINDER_TITLE_MAX,
        `Reminder title must not exceed ${REMINDER_TITLE_MAX} characters`,
      ),
    scheduledDate: z.string().trim().min(1, 'Reminder date is required'),
    scheduledTime: z.string().trim().min(1, 'Reminder time is required'),
    timezone: z
      .string()
      .trim()
      .min(1, 'Timezone is required')
      .refine(tz => isValidIanaTimezone(tz), {
        message: 'Enter a valid IANA timezone (e.g. Asia/Kolkata)',
      }),
    repeatRule: z
      .string()
      .trim()
      .refine(rule => isValidRepeatRuleString(rule), {
        message: 'Select a valid recurrence rule',
      }),
  })
  .superRefine((data, ctx) => {
    if (data.linkMode === 'task') {
      if (!/^[0-9a-fA-F]{24}$/.test(data.taskId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['taskId'],
          message: 'Select an active task',
        });
      }
    } else if (data.title.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['title'],
        message: 'Reminder title is required',
      });
    }

    const parsed = combineZoneDateAndTime(
      data.scheduledDate,
      data.scheduledTime,
      data.timezone,
    );
    if (!parsed.ok) {
      ctx.addIssue({
        code: 'custom',
        path: [
          parsed.field === 'time'
            ? 'scheduledTime'
            : parsed.field === 'timezone'
            ? 'timezone'
            : 'scheduledDate',
        ],
        message: parsed.message,
      });
    }
  });

export type ReminderFormValues = z.infer<typeof reminderFormSchema>;
