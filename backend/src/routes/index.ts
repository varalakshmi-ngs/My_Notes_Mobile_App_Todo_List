import { Router } from 'express';
import { sendSuccess } from '../utils/ApiError.js';

export interface ApiV1RouterDependencies {
  authRouter?: Router;
  taskRouter?: Router;
  reminderRouter?: Router;
  deviceRouter?: Router;
}

export function createApiV1Router(deps: ApiV1RouterDependencies = {}): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    sendSuccess(res, {
      statusCode: 200,
      message: 'Nuhvin To-Do API v1 boundary is active',
      data: {
        version: 'v1',
        phase: 'phase4-reminders',
      },
    });
  });

  if (deps.authRouter !== undefined) {
    router.use('/auth', deps.authRouter);
  }

  if (deps.taskRouter !== undefined) {
    router.use('/tasks', deps.taskRouter);
  }

  if (deps.reminderRouter !== undefined) {
    router.use('/reminders', deps.reminderRouter);
  }

  if (deps.deviceRouter !== undefined) {
    router.use('/devices', deps.deviceRouter);
  }

  return router;
}
