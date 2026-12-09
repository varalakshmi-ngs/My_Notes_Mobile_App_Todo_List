import { Router, type RequestHandler } from 'express';
import type { AuthController } from '../controllers/auth.controller.js';
import { authorizeAuthenticatedUser } from '../middleware/authorize.js';
import type { AuthRateLimiters } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  forgotPasswordBodySchema,
  listSessionsQuerySchema,
  loginBodySchema,
  logoutBodySchema,
  refreshBodySchema,
  registerBodySchema,
  resetPasswordBodySchema,
} from '../validators/auth.validator.js';

export interface AuthRouterDependencies {
  controller: AuthController;
  authenticate: RequestHandler;
  rateLimiters: AuthRateLimiters;
}

export function createAuthRouter(deps: AuthRouterDependencies): Router {
  const router = Router();
  const { controller, authenticate, rateLimiters } = deps;

  router.post(
    '/register',
    rateLimiters.register,
    validate({ body: registerBodySchema }),
    asyncHandler(controller.register),
  );

  router.post(
    '/login',
    rateLimiters.login,
    validate({ body: loginBodySchema }),
    asyncHandler(controller.login),
  );

  router.post(
    '/refresh',
    rateLimiters.refresh,
    validate({ body: refreshBodySchema }),
    asyncHandler(controller.refresh),
  );

  router.post('/logout', validate({ body: logoutBodySchema }), asyncHandler(controller.logout));

  router.get('/me', authenticate, authorizeAuthenticatedUser, asyncHandler(controller.me));

  router.get(
    '/sessions',
    authenticate,
    authorizeAuthenticatedUser,
    validate({ query: listSessionsQuerySchema }),
    asyncHandler(controller.listSessions),
  );

  router.post(
    '/forgot-password',
    rateLimiters.recovery,
    validate({ body: forgotPasswordBodySchema }),
    asyncHandler(controller.forgotPassword),
  );

  router.post(
    '/reset-password',
    rateLimiters.recovery,
    validate({ body: resetPasswordBodySchema }),
    asyncHandler(controller.resetPassword),
  );

  return router;
}
