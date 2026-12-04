import type { Request, Response } from 'express';
import type { TaskService } from '../services/task.service.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import {
  parseIdempotencyKeyHeader,
  parseOptionalIfMatchVersion,
  type CompleteTaskBodyInput,
  type CreateTaskBodyInput,
  type ListTasksQueryInput,
  type UpdateTaskBodyInput,
} from '../validators/task.validator.js';

function requireAuthUserId(req: Request): string {
  if (req.auth === undefined) {
    throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED');
  }
  return req.auth.userId;
}

export class TaskController {
  constructor(private readonly taskService: TaskService) {}

  create = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const body = req.body as CreateTaskBodyInput;
    const idempotencyKey = parseIdempotencyKeyHeader(req.headers['idempotency-key']);

    const { task, replayed } = await this.taskService.createTask({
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
      message: replayed ? 'Task creation replayed' : 'Task created successfully',
      data: { task },
    });
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const query = res.locals.validatedQuery as ListTasksQueryInput;
    const result = await this.taskService.listTasks({ userId, query });

    sendSuccess(res, {
      statusCode: 200,
      message: 'Tasks fetched successfully',
      data: result,
    });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const taskId = String(req.params.id);
    const task = await this.taskService.getTaskById({ userId, taskId });

    sendSuccess(res, {
      statusCode: 200,
      message: 'Task fetched successfully',
      data: { task },
    });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const taskId = String(req.params.id);
    const body = req.body as UpdateTaskBodyInput;

    const task = await this.taskService.updateTask({
      userId,
      taskId,
      body,
      requestId: req.requestId,
    });

    sendSuccess(res, {
      statusCode: 200,
      message: 'Task updated successfully',
      data: { task },
    });
  };

  complete = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const taskId = String(req.params.id);
    const body = req.body as CompleteTaskBodyInput;

    const task = await this.taskService.completeTask({
      userId,
      taskId,
      expectedVersion: body.version,
      requestId: req.requestId,
    });

    sendSuccess(res, {
      statusCode: 200,
      message: 'Task completed successfully',
      data: { task },
    });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const userId = requireAuthUserId(req);
    const taskId = String(req.params.id);
    const query = res.locals.validatedQuery as { version?: number } | undefined;
    const ifMatchVersion = parseOptionalIfMatchVersion(req.headers['if-match']);
    const expectedVersion = ifMatchVersion ?? query?.version;

    await this.taskService.deleteTask({
      userId,
      taskId,
      ...(expectedVersion !== undefined ? { expectedVersion } : {}),
      requestId: req.requestId,
    });

    res.status(204).send();
  };
}
