import { Router } from 'express';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export interface HealthRouterDependencies {
  isDraining: () => boolean;
  checkDatabaseReady: () => Promise<boolean>;
}

export function createHealthRouter(deps: HealthRouterDependencies): Router {
  const router = Router();

  router.get('/live', (_req, res) => {
    sendSuccess(res, {
      statusCode: 200,
      message: 'Service is live',
      data: {
        status: 'live',
        uptimeSeconds: Math.floor(process.uptime()),
      },
    });
  });

  router.get(
    '/ready',
    asyncHandler(async (_req, res) => {
      if (deps.isDraining()) {
        throw new ApiError(503, 'Service is not ready', 'SERVICE_UNAVAILABLE');
      }

      const databaseReady = await deps.checkDatabaseReady();
      if (!databaseReady) {
        throw new ApiError(503, 'Service is not ready', 'SERVICE_UNAVAILABLE');
      }

      sendSuccess(res, {
        statusCode: 200,
        message: 'Service is ready',
        data: {
          status: 'ready',
        },
      });
    }),
  );

  return router;
}
