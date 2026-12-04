import { z } from 'zod';
import { combineLocalDateAndTime } from '../../../shared/utils/dateTime';

export const TASK_TITLE_MAX = 120;
export const TASK_DESCRIPTION_MAX = 2000;
export const TASK_CATEGORY_MAX = 64;

export function buildTaskFormSchema(options?: { allowEmptyDueDate?: boolean }) {
  const allowEmptyDueDate = options?.allowEmptyDueDate === true;

  return z
    .object({
      title: z
        .string()
        .trim()
        .min(1, 'Title is required')
        .max(
          TASK_TITLE_MAX,
          `Title must not exceed ${TASK_TITLE_MAX} characters`,
        ),
      description: z
        .string()
        .trim()
        .max(
          TASK_DESCRIPTION_MAX,
          `Description must not exceed ${TASK_DESCRIPTION_MAX} characters`,
        ),
      category: z
        .string()
        .trim()
        .max(
          TASK_CATEGORY_MAX,
          `Category must not exceed ${TASK_CATEGORY_MAX} characters`,
        ),
      priority: z.enum(['low', 'medium', 'high']),
      status: z.enum(['pending', 'in_progress']),
      dueDate: z.string().trim(),
      dueTime: z.string().trim(),
    })
    .superRefine((data, ctx) => {
      const hasDate = data.dueDate.length > 0;
      const hasTime = data.dueTime.length > 0;

      if (!hasDate && !hasTime) {
        if (allowEmptyDueDate) {
          return;
        }
        ctx.addIssue({
          code: 'custom',
          path: ['dueDate'],
          message: 'Due date is required',
        });
        ctx.addIssue({
          code: 'custom',
          path: ['dueTime'],
          message: 'Due time is required',
        });
        return;
      }

      if (!hasDate) {
        ctx.addIssue({
          code: 'custom',
          path: ['dueDate'],
          message: 'Due date is required',
        });
        return;
      }

      if (!hasTime) {
        ctx.addIssue({
          code: 'custom',
          path: ['dueTime'],
          message: 'Due time is required',
        });
        return;
      }

      const combined = combineLocalDateAndTime(data.dueDate, data.dueTime);
      if (!combined.ok) {
        ctx.addIssue({
          code: 'custom',
          path: [combined.field === 'time' ? 'dueTime' : 'dueDate'],
          message: combined.message,
        });
      }
    });
}

export const taskFormSchema = buildTaskFormSchema({ allowEmptyDueDate: false });

export type TaskFormValues = z.infer<typeof taskFormSchema>;
