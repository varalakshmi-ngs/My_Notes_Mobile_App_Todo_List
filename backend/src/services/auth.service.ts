import type { Logger } from 'pino';
import type { AppEnv } from '../config/env.js';
import { toSafeSessionDto, type SafeSessionDto } from '../models/RefreshSession.model.js';
import { toSafeUserDto, type SafeUserDto } from '../models/User.model.js';
import {
  MAX_ROTATION_HISTORY,
  type RefreshSessionRepository,
} from '../repositories/refreshSession.repository.js';
import { DuplicateEmailError, type UserRepository } from '../repositories/user.repository.js';
import { ApiError } from '../utils/ApiError.js';
import {
  generateOpaqueToken,
  hashPassword,
  issueAccessJwt,
  sha256Hex,
  verifyDummyPassword,
  verifyPassword,
} from '../utils/crypto.js';
import type { RecoveryDeliveryAdapter } from './recoveryDelivery.service.js';

export interface AuthTokenBundle {
  user: SafeUserDto;
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  refreshExpiresAt: string;
}

export interface RefreshTokenBundle {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  refreshExpiresAt: string;
}

export interface ActiveSessionsPageResult {
  items: SafeSessionDto[];
  page: {
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  };
}

export interface AuthServiceDependencies {
  env: AppEnv;
  logger: Logger;
  userRepository: UserRepository;
  refreshSessionRepository: RefreshSessionRepository;
  recoveryDelivery: RecoveryDeliveryAdapter;
}

const MS_PER_DAY = 86_400_000;
const MS_PER_MINUTE = 60_000;

export class AuthService {
  private readonly env: AppEnv;
  private readonly logger: Logger;
  private readonly users: UserRepository;
  private readonly sessions: RefreshSessionRepository;
  private readonly recoveryDelivery: RecoveryDeliveryAdapter;

  constructor(deps: AuthServiceDependencies) {
    this.env = deps.env;
    this.logger = deps.logger;
    this.users = deps.userRepository;
    this.sessions = deps.refreshSessionRepository;
    this.recoveryDelivery = deps.recoveryDelivery;
  }

  async register(input: {
    name: string;
    email: string;
    password: string;
    phone: string;
    requestId: string;
  }): Promise<SafeUserDto> {
    const passwordHash = await hashPassword(input.password);

    try {
      const created = await this.users.createUser({
        name: input.name,
        email: input.email,
        passwordHash,
        phone: input.phone,
      });

      this.logger.info(
        {
          event: 'auth.register_succeeded',
          requestId: input.requestId,
          userId: String(created._id),
        },
        'auth_event',
      );

      return toSafeUserDto(created);
    } catch (err) {
      if (err instanceof DuplicateEmailError) {
        throw new ApiError(
          409,
          'An account with this email already exists',
          'EMAIL_ALREADY_EXISTS',
        );
      }
      throw err;
    }
  }

  async login(input: {
    email: string;
    password: string;
    deviceId?: string;
    userAgent?: string;
    requestId: string;
  }): Promise<AuthTokenBundle> {
    const user = await this.users.findByEmailForAuth(input.email);

    if (user === null) {
      await verifyDummyPassword(input.password);
      this.logger.warn(
        { event: 'auth.login_failed', reason: 'invalid_credentials', requestId: input.requestId },
        'auth_event',
      );
      throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const passwordMatches = await verifyPassword(user.passwordHash, input.password);
    if (!passwordMatches) {
      this.logger.warn(
        {
          event: 'auth.login_failed',
          reason: 'invalid_credentials',
          userId: String(user._id),
          requestId: input.requestId,
        },
        'auth_event',
      );
      throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (user.status !== 'active') {
      this.logger.warn(
        {
          event: 'auth.login_blocked_inactive',
          userId: String(user._id),
          accountStatus: user.status,
          requestId: input.requestId,
        },
        'auth_event',
      );
      throw new ApiError(403, 'Account is not active', 'ACCOUNT_INACTIVE');
    }

    const now = new Date();
    const refreshExpiresAt = new Date(now.getTime() + this.env.REFRESH_TOKEN_TTL_DAYS * MS_PER_DAY);
    const rawRefreshToken = generateOpaqueToken();
    const refreshTokenHash = sha256Hex(rawRefreshToken);

    const session = await this.sessions.createSession({
      userId: user._id,
      tokenHash: refreshTokenHash,
      credentialVersion: user.credentialVersion,
      ...(input.deviceId !== undefined ? { deviceId: input.deviceId } : {}),
      ...(input.userAgent !== undefined ? { userAgent: input.userAgent } : {}),
      expiresAt: refreshExpiresAt,
      now,
    });

    // Guard against a concurrent password reset that invalidated the snapshot used to verify password
    const stillValidSnapshot = await this.users.confirmActiveCredentialVersion(
      user._id,
      user.credentialVersion,
    );
    if (!stillValidSnapshot) {
      await this.sessions.deleteById(session._id);
      throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const accessToken = await issueAccessJwt(
      {
        sub: String(user._id),
        sid: session.familyId,
        cv: user.credentialVersion,
      },
      this.env,
    );

    this.logger.info(
      {
        event: 'auth.login_succeeded',
        userId: String(user._id),
        familyId: session.familyId,
        requestId: input.requestId,
      },
      'auth_event',
    );

    return {
      user: toSafeUserDto(user),
      accessToken,
      refreshToken: rawRefreshToken,
      tokenType: 'Bearer',
      expiresInSeconds: this.env.ACCESS_TOKEN_TTL_SECONDS,
      refreshExpiresAt: refreshExpiresAt.toISOString(),
    };
  }

  async refresh(input: { refreshToken: string; requestId: string }): Promise<RefreshTokenBundle> {
    const now = new Date();
    const presentedHash = sha256Hex(input.refreshToken);
    const nextRawRefreshToken = generateOpaqueToken();
    const nextTokenHash = sha256Hex(nextRawRefreshToken);
    const nextExpiresAt = new Date(now.getTime() + this.env.REFRESH_TOKEN_TTL_DAYS * MS_PER_DAY);

    const rotatedSession = await this.sessions.rotateTokenAtomically({
      presentedHash,
      nextTokenHash,
      now,
      nextExpiresAt,
    });

    if (rotatedSession === null) {
      const existing = await this.sessions.findByAnyTokenHash(presentedHash);
      if (existing === null) {
        throw new ApiError(401, 'Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
      }

      if (existing.previousTokenHashes.includes(presentedHash)) {
        const newlyRevoked = await this.sessions.revokeFamilyById(
          existing._id,
          'reuse_detected',
          now,
        );
        this.logger.warn(
          {
            event: 'auth.refresh_reuse_detected',
            userId: String(existing.userId),
            familyId: existing.familyId,
            newlyRevoked,
            requestId: input.requestId,
          },
          'auth_event',
        );
        throw new ApiError(401, 'Invalid or expired refresh token', 'REFRESH_TOKEN_REUSED');
      }

      if (existing.revokedAt !== null) {
        throw new ApiError(401, 'Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
      }

      if (existing.expiresAt <= now) {
        throw new ApiError(401, 'Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
      }

      if (existing.previousTokenHashes.length >= MAX_ROTATION_HISTORY) {
        await this.sessions.revokeFamilyById(existing._id, 'history_cap', now);
        throw new ApiError(
          401,
          'Session lifetime rotation limit reached; please sign in again',
          'SESSION_REAUTH_REQUIRED',
        );
      }

      throw new ApiError(401, 'Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
    }

    const user = await this.users.findById(rotatedSession.userId);
    if (user === null) {
      await this.sessions.revokeFamilyById(rotatedSession._id, 'account_status', now);
      throw new ApiError(401, 'Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
    }

    if (user.status !== 'active') {
      await this.sessions.revokeFamilyById(rotatedSession._id, 'account_status', now);
      this.logger.warn(
        {
          event: 'auth.refresh_blocked_inactive',
          userId: String(user._id),
          familyId: rotatedSession.familyId,
          accountStatus: user.status,
          requestId: input.requestId,
        },
        'auth_event',
      );
      throw new ApiError(403, 'Account is not active', 'ACCOUNT_INACTIVE');
    }

    if (user.credentialVersion !== rotatedSession.credentialVersion) {
      await this.sessions.revokeFamilyById(rotatedSession._id, 'password_reset', now);
      throw new ApiError(
        401,
        'Session has been invalidated; please sign in again',
        'SESSION_INVALIDATED',
      );
    }

    const accessToken = await issueAccessJwt(
      {
        sub: String(user._id),
        sid: rotatedSession.familyId,
        cv: user.credentialVersion,
      },
      this.env,
    );

    return {
      accessToken,
      refreshToken: nextRawRefreshToken,
      tokenType: 'Bearer',
      expiresInSeconds: this.env.ACCESS_TOKEN_TTL_SECONDS,
      refreshExpiresAt: nextExpiresAt.toISOString(),
    };
  }

  async logout(input: { refreshToken: string; requestId: string }): Promise<void> {
    const presentedHash = sha256Hex(input.refreshToken);
    const now = new Date();
    const outcome = await this.sessions.revokeFamilyByPresentedHash(presentedHash, 'logout', now);

    if (outcome.matched) {
      this.logger.info(
        {
          event: 'auth.logout',
          userId: outcome.userId,
          familyId: outcome.familyId,
          newlyRevoked: outcome.newlyRevoked,
          requestId: input.requestId,
        },
        'auth_event',
      );
    }
  }

  async forgotPassword(input: { email: string; requestId: string }): Promise<void> {
    if (!this.recoveryDelivery.isEnabled) {
      throw new ApiError(503, 'Password recovery is currently unavailable', 'RECOVERY_UNAVAILABLE');
    }

    const now = new Date();
    const rawResetToken = generateOpaqueToken(32);
    const resetTokenHash = sha256Hex(rawResetToken);
    const expiresAt = new Date(now.getTime() + this.env.PASSWORD_RESET_TTL_MINUTES * MS_PER_MINUTE);

    const updatedUser = await this.users.setResetTokenForActiveUser({
      email: input.email,
      resetTokenHash,
      expiresAt,
      requestedAt: now,
    });

    if (updatedUser === null) {
      return;
    }

    try {
      await this.recoveryDelivery.sendPasswordReset({
        toEmail: updatedUser.email,
        recipientName: updatedUser.name,
        resetToken: rawResetToken,
        expiresAt,
        requestId: input.requestId,
      });
    } catch (err) {
      this.logger.error(
        {
          event: 'auth.recovery_delivery_failed',
          userId: String(updatedUser._id),
          requestId: input.requestId,
          err,
        },
        'auth_event',
      );
    }
  }

  async resetPassword(input: {
    token: string;
    newPassword: string;
    requestId: string;
  }): Promise<void> {
    if (!this.recoveryDelivery.isEnabled) {
      throw new ApiError(503, 'Password recovery is currently unavailable', 'RECOVERY_UNAVAILABLE');
    }

    const now = new Date();
    const resetTokenHash = sha256Hex(input.token);
    const newPasswordHash = await hashPassword(input.newPassword);

    const updatedUser = await this.users.consumeResetTokenAndUpdatePassword({
      resetTokenHash,
      newPasswordHash,
      now,
    });

    if (updatedUser === null) {
      throw new ApiError(400, 'Invalid or expired password recovery token', 'INVALID_RESET_TOKEN');
    }

    const revokedCount = await this.sessions.revokeAllForUser(
      updatedUser._id,
      'password_reset',
      now,
      updatedUser.credentialVersion,
    );

    this.logger.info(
      {
        event: 'auth.password_reset_completed',
        userId: String(updatedUser._id),
        revokedSessions: revokedCount,
        requestId: input.requestId,
      },
      'auth_event',
    );
  }

  async listActiveSessions(input: {
    userId: string;
    currentSessionFamilyId?: string;
    page: number;
    limit: number;
  }): Promise<ActiveSessionsPageResult> {
    const result = await this.sessions.listActiveForUser({
      userId: input.userId,
      now: new Date(),
      page: input.page,
      limit: input.limit,
    });

    return {
      items: result.items.map((session) => toSafeSessionDto(session, input.currentSessionFamilyId)),
      page: {
        page: input.page,
        limit: input.limit,
        total: result.total,
        hasMore: result.hasMore,
      },
    };
  }
}
