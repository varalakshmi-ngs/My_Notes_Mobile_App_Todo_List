import type mongoose from 'mongoose';
import { UserModel, type UserStatus } from '../models/User.model.js';

export class DuplicateEmailError extends Error {
  constructor() {
    super('Email address is already registered');
    this.name = 'DuplicateEmailError';
  }
}

export interface PersistedUser {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  phone?: string | null;
  isVerified: boolean;
  status: UserStatus;
  credentialVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface PersistedUserWithPassword extends PersistedUser {
  passwordHash: string;
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  return (err as { code?: unknown }).code === 11000;
}

export class UserRepository {
  async createUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    phone?: string;
  }): Promise<PersistedUser> {
    try {
      const created = await UserModel.create({
        name: input.name,
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        isVerified: false,
        status: 'active',
        credentialVersion: 1,
      });

      return {
        _id: created._id,
        name: created.name,
        email: created.email,
        phone: created.phone ?? null,
        isVerified: created.isVerified,
        status: created.status,
        credentialVersion: created.credentialVersion,
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      };
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        throw new DuplicateEmailError();
      }
      throw err;
    }
  }

  async findByEmailForAuth(email: string): Promise<PersistedUserWithPassword | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const doc = await UserModel.findOne({ email: normalizedEmail })
      .select('+passwordHash')
      .lean<PersistedUserWithPassword | null>();
    return doc;
  }

  async findById(userId: string | mongoose.Types.ObjectId): Promise<PersistedUser | null> {
    return UserModel.findById(userId).lean<PersistedUser | null>();
  }

  async confirmActiveCredentialVersion(
    userId: mongoose.Types.ObjectId,
    expectedCredentialVersion: number,
  ): Promise<boolean> {
    const matched = await UserModel.exists({
      _id: userId,
      status: 'active',
      credentialVersion: expectedCredentialVersion,
    });
    return matched !== null;
  }

  async setResetTokenForActiveUser(input: {
    email: string;
    resetTokenHash: string;
    expiresAt: Date;
    requestedAt: Date;
  }): Promise<PersistedUser | null> {
    const normalizedEmail = input.email.trim().toLowerCase();
    return UserModel.findOneAndUpdate(
      { email: normalizedEmail, status: 'active' },
      {
        $set: {
          resetTokenHash: input.resetTokenHash,
          resetTokenExpiresAt: input.expiresAt,
          resetRequestedAt: input.requestedAt,
        },
      },
      { returnDocument: 'after' },
    ).lean<PersistedUser | null>();
  }

  async consumeResetTokenAndUpdatePassword(input: {
    resetTokenHash: string;
    newPasswordHash: string;
    now: Date;
  }): Promise<PersistedUser | null> {
    return UserModel.findOneAndUpdate(
      {
        resetTokenHash: input.resetTokenHash,
        resetTokenExpiresAt: { $gt: input.now },
        status: 'active',
      },
      {
        $set: { passwordHash: input.newPasswordHash },
        $unset: {
          resetTokenHash: 1,
          resetTokenExpiresAt: 1,
          resetRequestedAt: 1,
        },
        $inc: { credentialVersion: 1 },
      },
      { returnDocument: 'after' },
    ).lean<PersistedUser | null>();
  }
}
