import type { Request, RequestHandler } from 'express';
import { ApiError } from '../utils/ApiError.js';

/**
 * Ensures the request has an authenticated, active user context attached by
 * `createAuthenticateMiddleware` before reaching protected route controllers.
 */
export const authorizeAuthenticatedUser: RequestHandler = (req, _res, next) => {
  if (req.auth === undefined) {
    next(new ApiError(401, 'Authentication required', 'UNAUTHENTICATED'));
    return;
  }

  if (req.auth.user.status !== 'active') {
    next(new ApiError(403, 'Account is not active', 'ACCOUNT_INACTIVE'));
    return;
  }

  next();
};

/**
 * Reads the authenticated user's ID from `req.auth` or fails closed with 401.
 */
export function requireAuthUserId(req: Request): string {
  if (req.auth === undefined) {
    throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED');
  }
  return req.auth.userId;
}
