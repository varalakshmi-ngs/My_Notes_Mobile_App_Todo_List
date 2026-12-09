import { Router, type RequestHandler } from 'express';
import type { TaskController } from '../controllers/task.controller.js';
import { authorizeAuthenticatedUser } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  completeTaskBodySchema,
  createTaskBodySchema,
  deleteTaskQuerySchema,
  listTasksQuerySchema,
  taskIdParamsSchema,
  updateTaskBodySchema,
} from '../validators/task.validator.js';

export interface TaskRouterDependencies {
  controller: TaskController;
  authenticate: RequestHandler;
}

export function createTaskRouter(deps: TaskRouterDependencies): Router {
  const router = Router();
  const { controller, authenticate } = deps;

  router.use(authenticate, authorizeAuthenticatedUser);

  router.post('/', validate({ body: createTaskBodySchema }), asyncHandler(controller.create));

  router.get('/', validate({ query: listTasksQuerySchema }), asyncHandler(controller.list));

  router.get('/:id', validate({ params: taskIdParamsSchema }), asyncHandler(controller.getById));

  router.patch(
    '/:id',
    validate({ params: taskIdParamsSchema, body: updateTaskBodySchema }),
    asyncHandler(controller.update),
  );

  router.patch(
    '/:id/complete',
    validate({ params: taskIdParamsSchema, body: completeTaskBodySchema }),
    asyncHandler(controller.complete),
  );

  router.delete(
    '/:id',
    validate({ params: taskIdParamsSchema, query: deleteTaskQuerySchema }),
    asyncHandler(controller.remove),
  );

  return router;
}
