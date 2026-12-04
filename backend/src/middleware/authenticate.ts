import type { RequestHandler } from 'express';
import mongoose from 'mongoose';
import type { AppEnv } from '../config/env.js';
import { toSafeUserDto } from '../models/User.model.js';
import type { RefreshSessionRepository } from '../repositories/refreshSession.repository.js';
import type { UserRepository } from '../repositories/user.repository.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAccessJwt } from '../utils/crypto.js';

export interface AuthenticateDependencies {
  env: AppEnv;
  userRepository: UserRepository;
  refreshSessionRepository: RefreshSessionRepository;
}

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (typeof authorizationHeader !== 'string') {
    return null;
  }
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  return match?.[1] ?? null;
}

export function createAuthenticateMiddleware(deps: AuthenticateDependencies): RequestHandler {
  return asyncHandler(async (req, _res, next) => {
    const token = extractBearerToken(req.headers.authorization);
    if (token === null) {
      throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED');
    }

    const claims = await verifyAccessJwt(token, deps.env);
    if (claims === null || !mongoose.Types.ObjectId.isValid(claims.sub)) {
      throw new ApiError(401, 'Invalid or expired access token', 'INVALID_ACCESS_TOKEN');
    }

    const user = await deps.userRepository.findById(claims.sub);
    if (user === null) {
      throw new ApiError(401, 'Invalid or expired access token', 'INVALID_ACCESS_TOKEN');
    }

    if (user.status !== 'active') {
      throw new ApiError(403, 'Account is not active', 'ACCOUNT_INACTIVE');
    }

    if (user.credentialVersion !== claims.cv) {
      throw new ApiError(
        401,
        'Session has been invalidated; please sign in again',
        'SESSION_INVALIDATED',
      );
    }

    const activeSession = await deps.refreshSessionRepository.findActiveFamily(
      claims.sid,
      user._id,
      new Date(),
      user.credentialVersion,
    );
    if (activeSession === null) {
      throw new ApiError(
        401,
        'Session is no longer active; please sign in again',
        'SESSION_INVALIDATED',
      );
    }

    req.auth = {
      userId: String(user._id),
      sessionFamilyId: claims.sid,
      credentialVersion: user.credentialVersion,
      user: toSafeUserDto(user),
    };

    next();
  });
}
