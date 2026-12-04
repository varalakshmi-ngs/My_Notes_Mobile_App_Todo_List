import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export const DEVICE_PLATFORMS = ['android', 'ios'] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

export const PUSH_PROVIDERS = ['fcm', 'apns'] as const;
export type PushProvider = (typeof PUSH_PROVIDERS)[number];

const devicePushTokenSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    deviceId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
    platform: {
      type: String,
      enum: DEVICE_PLATFORMS,
      required: true,
    },
    provider: {
      type: String,
      enum: PUSH_PROVIDERS,
      required: true,
    },
    token: {
      type: String,
      required: true,
      select: false,
      maxlength: 4096,
    },
    tokenHash: {
      type: String,
      required: true,
      maxlength: 64,
    },
    appVersion: {
      type: String,
      default: null,
      maxlength: 64,
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    lastRegisteredAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'device_push_tokens',
  },
);

devicePushTokenSchema.index({ userId: 1, deviceId: 1 }, { unique: true });
devicePushTokenSchema.index({ tokenHash: 1 });
devicePushTokenSchema.index({ userId: 1, isActive: 1 });

export type DevicePushTokenDocument = InferSchemaType<typeof devicePushTokenSchema> & {
  _id: mongoose.Types.ObjectId;
};

export interface SafeDevicePushTokenDto {
  deviceId: string;
  platform: DevicePlatform;
  provider: PushProvider;
  appVersion: string | null;
  isActive: boolean;
  lastRegisteredAt: string;
}

export function toSafeDevicePushTokenDto(doc: {
  deviceId: string;
  platform: DevicePlatform;
  provider: PushProvider;
  appVersion: string | null;
  isActive: boolean;
  lastRegisteredAt: Date;
}): SafeDevicePushTokenDto {
  return {
    deviceId: doc.deviceId,
    platform: doc.platform,
    provider: doc.provider,
    appVersion: doc.appVersion ?? null,
    isActive: doc.isActive,
    lastRegisteredAt: doc.lastRegisteredAt.toISOString(),
  };
}

export const DevicePushTokenModel = mongoose.model('DevicePushToken', devicePushTokenSchema);
