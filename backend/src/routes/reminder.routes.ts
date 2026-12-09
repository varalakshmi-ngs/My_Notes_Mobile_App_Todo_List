import { Router, type RequestHandler } from 'express';
import type { ReminderController } from '../controllers/reminder.controller.js';
import { authorizeAuthenticatedUser } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createReminderBodySchema,
  deleteReminderQuerySchema,
  listRemindersQuerySchema,
  reminderIdParamsSchema,
  updateReminderBodySchema,
} from '../validators/reminder.validator.js';

export interface ReminderRouterDependencies {
  controller: ReminderController;
  authenticate: RequestHandler;
}

export function createReminderRouter(deps: ReminderRouterDependencies): Router {
  const router = Router();
  const { controller, authenticate } = deps;

  router.use(authenticate, authorizeAuthenticatedUser);

  router.post('/', validate({ body: createReminderBodySchema }), asyncHandler(controller.create));

  router.get('/', validate({ query: listRemindersQuerySchema }), asyncHandler(controller.list));

  router.get(
    '/:id',
    validate({ params: reminderIdParamsSchema }),
    asyncHandler(controller.getById),
  );

  router.patch(
    '/:id',
    validate({ params: reminderIdParamsSchema, body: updateReminderBodySchema }),
    asyncHandler(controller.update),
  );

  router.delete(
    '/:id',
    validate({ params: reminderIdParamsSchema, query: deleteReminderQuerySchema }),
    asyncHandler(controller.remove),
  );

  return router;
}
