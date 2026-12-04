import mongoose, { Schema, type InferSchemaType } from 'mongoose';

export const USER_STATUSES = ['active', 'suspended', 'deleted'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

const userSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 24,
      default: undefined,
    },
    isVerified: {
      type: Boolean,
      required: true,
      default: false,
    },
    status: {
      type: String,
      enum: USER_STATUSES,
      required: true,
      default: 'active',
    },
    credentialVersion: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
    },
    resetTokenHash: {
      type: String,
      select: false,
      default: undefined,
    },
    resetTokenExpiresAt: {
      type: Date,
      select: false,
      default: undefined,
    },
    resetRequestedAt: {
      type: Date,
      select: false,
      default: undefined,
    },
  },
  {
    collection: 'users',
    timestamps: true,
  },
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ resetTokenHash: 1 }, { sparse: true });

export type UserDocumentShape = InferSchemaType<typeof userSchema> & {
  _id: mongoose.Types.ObjectId;
};

export interface SafeUserDto {
  id: string;
  name: string;
  email: string;
  phone?: string;
  isVerified: boolean;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export function toSafeUserDto(user: {
  _id: mongoose.Types.ObjectId | string;
  name: string;
  email: string;
  phone?: string | null;
  isVerified: boolean;
  status: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}): SafeUserDto {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    ...(typeof user.phone === 'string' && user.phone.length > 0 ? { phone: user.phone } : {}),
    isVerified: user.isVerified,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export const UserModel = mongoose.model('User', userSchema);
