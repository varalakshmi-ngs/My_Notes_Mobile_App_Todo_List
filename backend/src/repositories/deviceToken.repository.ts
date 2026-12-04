import type mongoose from 'mongoose';
import {
  DevicePushTokenModel,
  type DevicePlatform,
  type PushProvider,
} from '../models/DevicePushToken.model.js';

export interface PersistedDevicePushToken {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  deviceId: string;
  platform: DevicePlatform;
  provider: PushProvider;
  token?: string;
  tokenHash: string;
  appVersion: string | null;
  isActive: boolean;
  lastRegisteredAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export class DeviceTokenRepository {
  async upsertToken(input: {
    userId: mongoose.Types.ObjectId;
    deviceId: string;
    platform: DevicePlatform;
    provider: PushProvider;
    token: string;
    tokenHash: string;
    appVersion: string | null;
    now: Date;
  }): Promise<PersistedDevicePushToken> {
    // Deactivate this same token on any other user account (shared device sign-out safety)
    await DevicePushTokenModel.updateMany(
      {
        tokenHash: input.tokenHash,
        userId: { $ne: input.userId },
        isActive: true,
      },
      {
        $set: {
          isActive: false,
          revokedAt: input.now,
        },
      },
    ).exec();

    const doc = await DevicePushTokenModel.findOneAndUpdate(
      {
        userId: input.userId,
        deviceId: input.deviceId,
      },
      {
        $set: {
          platform: input.platform,
          provider: input.provider,
          token: input.token,
          tokenHash: input.tokenHash,
          appVersion: input.appVersion,
          isActive: true,
          lastRegisteredAt: input.now,
          revokedAt: null,
        },
      },
      { returnDocument: 'after', upsert: true, runValidators: true },
    )
      .lean<PersistedDevicePushToken>()
      .exec();

    if (doc === null) {
      throw new Error('Failed to upsert device push token');
    }
    return doc;
  }

  async deactivateForDevice(
    userId: mongoose.Types.ObjectId,
    deviceId: string,
    now: Date,
  ): Promise<boolean> {
    const res = await DevicePushTokenModel.updateOne(
      { userId, deviceId, isActive: true },
      { $set: { isActive: false, revokedAt: now } },
    ).exec();
    return (res.modifiedCount ?? 0) > 0;
  }

  async findActiveTokensForUser(
    userId: mongoose.Types.ObjectId,
  ): Promise<Array<PersistedDevicePushToken & { token: string }>> {
    return DevicePushTokenModel.find({ userId, isActive: true })
      .select('+token')
      .lean<Array<PersistedDevicePushToken & { token: string }>>()
      .exec();
  }

  async deactivateByTokenHashes(tokenHashes: string[], now: Date): Promise<number> {
    if (tokenHashes.length === 0) {
      return 0;
    }
    const res = await DevicePushTokenModel.updateMany(
      { tokenHash: { $in: tokenHashes }, isActive: true },
      { $set: { isActive: false, revokedAt: now } },
    ).exec();
    return res.modifiedCount ?? 0;
  }

  async pruneRevokedOlderThan(cutoff: Date): Promise<number> {
    const res = await DevicePushTokenModel.deleteMany({
      isActive: false,
      revokedAt: { $ne: null, $lt: cutoff },
    }).exec();
    return res.deletedCount ?? 0;
  }
}
