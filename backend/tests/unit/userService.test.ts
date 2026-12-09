import mongoose from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type { UserRepository } from '../../src/repositories/user.repository.js';
import { UserService } from '../../src/services/user.service.js';
import { ApiError } from '../../src/utils/ApiError.js';

describe('UserService', () => {
  const userId = new mongoose.Types.ObjectId('507f1f77bcf86cd799439011');
  const now = new Date('2026-12-09T00:00:00.000Z');

  it('returns safe user DTO for an active user', async () => {
    const findById = vi.fn().mockResolvedValue({
      _id: userId,
      name: 'Alice',
      email: 'alice@example.com',
      phone: '+919876543210',
      isVerified: true,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    const service = new UserService({
      userRepository: { findById } as unknown as UserRepository,
    });

    const profile = await service.getCurrentProfile(String(userId));

    expect(findById).toHaveBeenCalledWith(String(userId));
    expect(profile).toEqual({
      id: String(userId),
      name: 'Alice',
      email: 'alice@example.com',
      phone: '+919876543210',
      isVerified: true,
      status: 'active',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
  });

  it('throws 401 when user does not exist', async () => {
    const service = new UserService({
      userRepository: {
        findById: vi.fn().mockResolvedValue(null),
      } as unknown as UserRepository,
    });

    await expect(service.getCurrentProfile(String(userId))).rejects.toMatchObject({
      statusCode: 401,
      code: 'INVALID_ACCESS_TOKEN',
    });
  });

  it('throws 403 ACCOUNT_INACTIVE when user is suspended or deleted', async () => {
    for (const status of ['suspended', 'deleted'] as const) {
      const service = new UserService({
        userRepository: {
          findById: vi.fn().mockResolvedValue({
            _id: userId,
            name: 'Alice',
            email: 'alice@example.com',
            isVerified: true,
            status,
            createdAt: now,
            updatedAt: now,
          }),
        } as unknown as UserRepository,
      });

      const err = await service.getCurrentProfile(String(userId)).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).statusCode).toBe(403);
      expect((err as ApiError).code).toBe('ACCOUNT_INACTIVE');
    }
  });
});
