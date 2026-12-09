import { randomUUID } from 'node:crypto';
import type mongoose from 'mongoose';
import {
  RefreshSessionModel,
  type RefreshSessionDocumentShape,
  type RefreshSessionRevocationReason,
} from '../models/RefreshSession.model.js';

export const MAX_ROTATION_HISTORY = 200;

export interface PersistedRefreshSession {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  familyId: string;
  tokenHash: string;
  previousTokenHashes: string[];
  credentialVersion: number;
  deviceId?: string | null;
  userAgent?: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason?: RefreshSessionRevocationReason | null;
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export class RefreshSessionRepository {
  async createSession(input: {
    userId: mongoose.Types.ObjectId;
    tokenHash: string;
    credentialVersion: number;
    deviceId?: string;
    userAgent?: string;
    expiresAt: Date;
    now: Date;
  }): Promise<PersistedRefreshSession> {
    const created = await RefreshSessionModel.create({
      userId: input.userId,
      familyId: randomUUID(),
      tokenHash: input.tokenHash,
      previousTokenHashes: [],
      credentialVersion: input.credentialVersion,
      ...(input.deviceId !== undefined ? { deviceId: input.deviceId } : {}),
      ...(input.userAgent !== undefined ? { userAgent: input.userAgent } : {}),
      expiresAt: input.expiresAt,
      revokedAt: null,
      lastUsedAt: input.now,
    });

    return {
      _id: created._id,
      userId: created.userId,
      familyId: created.familyId,
      tokenHash: created.tokenHash,
      previousTokenHashes: created.previousTokenHashes,
      credentialVersion: created.credentialVersion,
      deviceId: created.deviceId ?? null,
      userAgent: created.userAgent ?? null,
      expiresAt: created.expiresAt,
      revokedAt: created.revokedAt ?? null,
      revokedReason: created.revokedReason ?? null,
      lastUsedAt: created.lastUsedAt,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
  }

  async rotateTokenAtomically(input: {
    presentedHash: string;
    nextTokenHash: string;
    now: Date;
    nextExpiresAt: Date;
  }): Promise<PersistedRefreshSession | null> {
    return RefreshSessionModel.findOneAndUpdate(
      {
        tokenHash: input.presentedHash,
        revokedAt: null,
        expiresAt: { $gt: input.now },
        [`previousTokenHashes.${MAX_ROTATION_HISTORY - 1}`]: { $exists: false },
      },
      {
        $set: {
          tokenHash: input.nextTokenHash,
          lastUsedAt: input.now,
          expiresAt: input.nextExpiresAt,
        },
        $push: { previousTokenHashes: input.presentedHash },
      },
      { returnDocument: 'after' },
    ).lean<PersistedRefreshSession | null>();
  }

  async findByAnyTokenHash(presentedHash: string): Promise<PersistedRefreshSession | null> {
    return RefreshSessionModel.findOne({
      $or: [{ tokenHash: presentedHash }, { previousTokenHashes: presentedHash }],
    }).lean<PersistedRefreshSession | null>();
  }

  async revokeFamilyById(
    sessionId: mongoose.Types.ObjectId,
    reason: RefreshSessionRevocationReason,
    now: Date,
  ): Promise<boolean> {
    const result = await RefreshSessionModel.updateOne(
      { _id: sessionId, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: reason } },
    );
    return result.modifiedCount > 0;
  }

  async revokeFamilyByPresentedHash(
    presentedHash: string,
    reason: RefreshSessionRevocationReason,
    now: Date,
  ): Promise<{ matched: boolean; familyId?: string; userId?: string; newlyRevoked: boolean }> {
    const updated = await RefreshSessionModel.findOneAndUpdate(
      {
        $or: [{ tokenHash: presentedHash }, { previousTokenHashes: presentedHash }],
        revokedAt: null,
      },
      {
        $set: { revokedAt: now, revokedReason: reason },
      },
      { returnDocument: 'after' },
    ).lean<PersistedRefreshSession | null>();

    if (updated !== null) {
      return {
        matched: true,
        familyId: updated.familyId,
        userId: String(updated.userId),
        newlyRevoked: true,
      };
    }

    const existing = await this.findByAnyTokenHash(presentedHash);
    if (existing !== null) {
      return {
        matched: true,
        familyId: existing.familyId,
        userId: String(existing.userId),
        newlyRevoked: false,
      };
    }

    return { matched: false, newlyRevoked: false };
  }

  async revokeAllForUser(
    userId: mongoose.Types.ObjectId | string,
    reason: RefreshSessionRevocationReason,
    now: Date,
    belowCredentialVersion?: number,
  ): Promise<number> {
    const filter: mongoose.QueryFilter<RefreshSessionDocumentShape> = {
      userId,
      revokedAt: null,
    };
    if (belowCredentialVersion !== undefined) {
      filter.credentialVersion = { $lt: belowCredentialVersion };
    }
    const result = await RefreshSessionModel.updateMany(filter, {
      $set: { revokedAt: now, revokedReason: reason },
    });
    return result.modifiedCount;
  }

  async findActiveFamily(
    familyId: string,
    userId: string | mongoose.Types.ObjectId,
    now: Date,
    expectedCredentialVersion?: number,
  ): Promise<PersistedRefreshSession | null> {
    return RefreshSessionModel.findOne({
      familyId,
      userId,
      revokedAt: null,
      expiresAt: { $gt: now },
      ...(expectedCredentialVersion !== undefined
        ? { credentialVersion: expectedCredentialVersion }
        : {}),
    }).lean<PersistedRefreshSession | null>();
  }

  async listActiveForUser(input: {
    userId: mongoose.Types.ObjectId | string;
    now: Date;
    page: number;
    limit: number;
  }): Promise<{
    items: Array<{
      _id: mongoose.Types.ObjectId;
      familyId: string;
      deviceId?: string | null;
      userAgent?: string | null;
      lastUsedAt: Date;
    }>;
    total: number;
    hasMore: boolean;
  }> {
    const filter: mongoose.QueryFilter<RefreshSessionDocumentShape> = {
      userId: input.userId,
      revokedAt: null,
      expiresAt: { $gt: input.now },
    };
    const skip = (input.page - 1) * input.limit;

    const [rows, total] = await Promise.all([
      RefreshSessionModel.find(filter)
        .select('_id familyId deviceId userAgent lastUsedAt')
        .sort({ lastUsedAt: -1, _id: -1 })
        .skip(skip)
        .limit(input.limit + 1)
        .lean<
          Array<{
            _id: mongoose.Types.ObjectId;
            familyId: string;
            deviceId?: string | null;
            userAgent?: string | null;
            lastUsedAt: Date;
          }>
        >(),
      RefreshSessionModel.countDocuments(filter),
    ]);

    const hasMore = rows.length > input.limit;
    const items = hasMore ? rows.slice(0, input.limit) : rows;
    return { items, total, hasMore };
  }

  async deleteById(sessionId: mongoose.Types.ObjectId): Promise<void> {
    await RefreshSessionModel.deleteOne({ _id: sessionId });
  }
}
