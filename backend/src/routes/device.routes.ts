import { Router, type RequestHandler } from 'express';
import type { DeviceController } from '../controllers/device.controller.js';
import { authorizeAuthenticatedUser } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  deviceIdParamsSchema,
  registerPushTokenBodySchema,
} from '../validators/device.validator.js';

export interface DeviceRouterDependencies {
  controller: DeviceController;
  authenticate: RequestHandler;
}

export function createDeviceRouter(deps: DeviceRouterDependencies): Router {
  const router = Router();
  const { controller, authenticate } = deps;

  router.use(authenticate, authorizeAuthenticatedUser);

  router.post(
    '/push-token',
    validate({ body: registerPushTokenBodySchema }),
    asyncHandler(controller.registerPushToken),
  );

  router.delete(
    '/push-token/:deviceId',
    validate({ params: deviceIdParamsSchema }),
    asyncHandler(controller.revokePushToken),
  );

  return router;
}
