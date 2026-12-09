import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export const REFRESH_SESSION_REVOCATION_REASONS = [
  'logout',
  'reuse_detected',
  'password_reset',
  'account_status',
  'history_cap',
] as const;

export type RefreshSessionRevocationReason = (typeof REFRESH_SESSION_REVOCATION_REASONS)[number];

const refreshSessionSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    familyId: {
      type: String,
      required: true,
      unique: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    previousTokenHashes: {
      type: [String],
      required: true,
      default: [],
    },
    credentialVersion: {
      type: Number,
      required: true,
      min: 1,
    },
    deviceId: {
      type: String,
      trim: true,
      maxlength: 128,
      default: undefined,
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: 256,
      default: undefined,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      enum: REFRESH_SESSION_REVOCATION_REASONS,
      default: undefined,
    },
    lastUsedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
  },
  {
    collection: 'refresh_sessions',
    timestamps: true,
  },
);

refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshSessionSchema.index({ previousTokenHashes: 1 });
refreshSessionSchema.index({ userId: 1, revokedAt: 1 });
refreshSessionSchema.index({ userId: 1, revokedAt: 1, lastUsedAt: -1, _id: -1 });

export type RefreshSessionDocumentShape = InferSchemaType<typeof refreshSessionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export interface SafeSessionDto {
  id: string;
  deviceLabel: string;
  lastUsedAt: string;
  isCurrent: boolean;
}

/**
 * Derives a short, human-readable device label from stored session metadata
 * without ever exposing raw device IDs, family IDs, or full user-agent strings.
 */
export function deriveDeviceLabel(input: {
  deviceId?: string | null | undefined;
  userAgent?: string | null | undefined;
}): string {
  const ua = typeof input.userAgent === 'string' ? input.userAgent.toLowerCase() : '';
  const dev = typeof input.deviceId === 'string' ? input.deviceId.toLowerCase() : '';

  if (ua.includes('android') || ua.includes('okhttp') || ua.includes('dalvik')) {
    return 'Android device';
  }
  if (
    ua.includes('iphone') ||
    ua.includes('ipad') ||
    ua.includes('cfnetwork') ||
    ua.includes('darwin')
  ) {
    return 'iOS device';
  }
  if (ua.includes('expo')) {
    return 'Expo app';
  }
  if (
    ua.includes('mozilla') ||
    ua.includes('chrome') ||
    ua.includes('safari') ||
    ua.includes('firefox') ||
    ua.includes('edg')
  ) {
    return 'Web browser';
  }

  if (dev.includes('android')) {
    return 'Android device';
  }
  if (dev.includes('ios') || dev.includes('iphone') || dev.includes('ipad')) {
    return 'iOS device';
  }
  if (dev.includes('web')) {
    return 'Web browser';
  }

  return 'Unknown device';
}

export function toSafeSessionDto(
  session: {
    _id: mongoose.Types.ObjectId | string;
    familyId: string;
    deviceId?: string | null | undefined;
    userAgent?: string | null | undefined;
    lastUsedAt: Date;
  },
  currentSessionFamilyId?: string,
): SafeSessionDto {
  return {
    id: String(session._id),
    deviceLabel: deriveDeviceLabel({
      deviceId: session.deviceId,
      userAgent: session.userAgent,
    }),
    lastUsedAt: session.lastUsedAt.toISOString(),
    isCurrent:
      typeof currentSessionFamilyId === 'string' &&
      currentSessionFamilyId.length > 0 &&
      session.familyId === currentSessionFamilyId,
  };
}

export const RefreshSessionModel = mongoose.model('RefreshSession', refreshSessionSchema);
