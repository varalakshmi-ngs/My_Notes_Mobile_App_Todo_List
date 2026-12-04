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

export type RefreshSessionDocumentShape = InferSchemaType<typeof refreshSessionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const RefreshSessionModel = mongoose.model('RefreshSession', refreshSessionSchema);
