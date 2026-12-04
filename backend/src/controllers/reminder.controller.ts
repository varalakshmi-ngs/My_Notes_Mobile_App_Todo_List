import type { Request, Response } from 'express';
import type { ReminderService } from '../services/reminder.service.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import {
  parseIdempotencyKeyHeader,
  parseOptionalIfMatchVersion,
  type CreateReminderBodyInput,
  type ListRemindersQueryInput,
  type UpdateReminderBodyInput,
} from '../validators/reminder.validator.js';

function requireAuthUserId(req: Request): string {
  if (req.auth === undefined) {
    throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED');
  }
  return req.auth.userId;
}

export class ReminderController {
  constructor(private readonly reminderService: ReminderService) {}

  create = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const body = req.body as CreateReminderBodyInput;
    const idempotencyKey = parseIdempotencyKeyHeader(req.headers['idempotency-key']);

    const { reminder, replayed } = await this.reminderService.createReminder({
      userId,
      body,
      ...(idempotencyKey !== undefined ? { idempotencyKey } : {}),
      requestId: req.requestId,
    });

    if (replayed) {
      res.setHeader('Idempotency-Replayed', 'true');
    }

    sendSuccess(res, {
      statusCode: replayed ? 200 : 201,
      message: replayed ? 'Reminder creation replayed' : 'Reminder created successfully',
      data: { reminder },
    });
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const query = res.locals.validatedQuery as ListRemindersQueryInput;
    const result = await this.reminderService.listReminders({ userId, query });

    sendSuccess(res, {
      statusCode: 200,
      message: 'Reminders fetched successfully',
      data: result,
    });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const reminderId = String(req.params.id);
    const result = await this.reminderService.getReminderById({ userId, reminderId });

    sendSuccess(res, {
      statusCode: 200,
      message: 'Reminder fetched successfully',
      data: result,
    });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const reminderId = String(req.params.id);
    const body = req.body as UpdateReminderBodyInput;

    const reminder = await this.reminderService.updateReminder({
      userId,
      reminderId,
      body,
      requestId: req.requestId,
    });

    sendSuccess(res, {
      statusCode: 200,
      message: 'Reminder updated successfully',
      data: { reminder },
    });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const reminderId = String(req.params.id);
    const query = res.locals.validatedQuery as { version?: number } | undefined;
    const ifMatchVersion = parseOptionalIfMatchVersion(req.headers['if-match']);
    const expectedVersion = ifMatchVersion ?? query?.version;

    await this.reminderService.deleteReminder({
      userId,
      reminderId,
      ...(expectedVersion !== undefined ? { expectedVersion } : {}),
      requestId: req.requestId,
    });

    res.status(204).send();
  };
}
