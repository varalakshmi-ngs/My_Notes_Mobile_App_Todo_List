import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { parseEnv } from '../../src/config/env.js';
import { AuthController } from '../../src/controllers/auth.controller.js';
import { deriveDeviceLabel, toSafeSessionDto } from '../../src/models/RefreshSession.model.js';
import type { RefreshSessionRepository } from '../../src/repositories/refreshSession.repository.js';
import type { UserRepository } from '../../src/repositories/user.repository.js';
import { AuthService } from '../../src/services/auth.service.js';
import { InMemoryRecoveryDeliveryAdapter } from '../../src/services/recoveryDelivery.service.js';
import { createLogger } from '../../src/utils/logger.js';
import { listSessionsQuerySchema } from '../../src/validators/auth.validator.js';

function buildEnv() {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '5000',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/nuhvin_unit_test',
    CORS_ORIGIN: 'http://localhost:8081',
    JWT_ACCESS_SECRET: 'unit-test-only-session-listing-secret-32-chars',
    LOG_LEVEL: 'silent',
    PASSWORD_RECOVERY_MODE: 'capture',
  });
}

describe('Session listing unit & boundary behavior', () => {
  it('derives short readable device labels and omits sensitive fields in SafeSessionDto', () => {
    expect(deriveDeviceLabel({ userAgent: 'okhttp/4.12.0 Android/14' })).toBe('Android device');
    expect(deriveDeviceLabel({ userAgent: 'NuhvinTodo/1.0 CFNetwork/1496 Darwin/23.5.0' })).toBe(
      'iOS device',
    );
    expect(deriveDeviceLabel({ userAgent: 'Expo/2.31.0' })).toBe('Expo app');
    expect(
      deriveDeviceLabel({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0',
      }),
    ).toBe('Web browser');
    expect(deriveDeviceLabel({ deviceId: 'android-emu-1', userAgent: null })).toBe(
      'Android device',
    );
    expect(deriveDeviceLabel({ deviceId: null, userAgent: null })).toBe('Unknown device');

    const now = new Date('2026-12-09T04:00:00.000Z');
    const dtoCurrent = toSafeSessionDto(
      {
        _id: new mongoose.Types.ObjectId('675f4a8b9d32e1001c4b8f01'),
        familyId: 'fam-current',
        deviceId: 'raw-device-secret-id',
        userAgent: 'okhttp/4.12.0 Android/14',
        lastUsedAt: now,
      },
      'fam-current',
    );
    expect(dtoCurrent).toEqual({
      id: '675f4a8b9d32e1001c4b8f01',
      deviceLabel: 'Android device',
      lastUsedAt: '2026-12-09T04:00:00.000Z',
      isCurrent: true,
    });
    expect(Object.keys(dtoCurrent)).toEqual(['id', 'deviceLabel', 'lastUsedAt', 'isCurrent']);

    // Older / unidentifiable current session omits badge (isCurrent: false)
    const dtoUnknownCurrent = toSafeSessionDto(
      {
        _id: new mongoose.Types.ObjectId('675f4a8b9d32e1001c4b8f02'),
        familyId: 'fam-older',
        deviceId: null,
        userAgent: null,
        lastUsedAt: now,
      },
      undefined,
    );
    expect(dtoUnknownCurrent.isCurrent).toBe(false);
    expect(dtoUnknownCurrent.deviceLabel).toBe('Unknown device');
  });

  it('validates bounded page/limit query params', () => {
    expect(listSessionsQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(listSessionsQuerySchema.parse({ page: '2', limit: '10' })).toEqual({
      page: 2,
      limit: 10,
    });
    expect(() => listSessionsQuerySchema.parse({ limit: '51' })).toThrow();
    expect(() => listSessionsQuerySchema.parse({ page: '0' })).toThrow();
  });

  it('rejects unauthenticated GET /api/v1/auth/sessions with 401', async () => {
    const app = createApp({
      env: buildEnv(),
      logger: createLogger('silent'),
      isDraining: () => false,
      checkDatabaseReady: () => Promise.resolve(true),
    });

    const res = await request(app).get('/api/v1/auth/sessions');
    expect(res.status).toBe(401);
  });

  it('returns active sessions scoped to req.auth.userId with Cache-Control: no-store', async () => {
    const now = new Date('2026-12-09T05:00:00.000Z');
    const listActiveForUser = vi.fn().mockResolvedValue({
      items: [
        {
          _id: new mongoose.Types.ObjectId('675f4a8b9d32e1001c4b8f10'),
          familyId: 'fam-1',
          deviceId: 'raw-1',
          userAgent: 'okhttp/4.12.0 Android',
          lastUsedAt: now,
        },
        {
          _id: new mongoose.Types.ObjectId('675f4a8b9d32e1001c4b8f11'),
          familyId: 'fam-2',
          deviceId: null,
          userAgent: null,
          lastUsedAt: new Date('2026-12-09T04:00:00.000Z'),
        },
      ],
      total: 2,
      hasMore: false,
    });

    const authService = new AuthService({
      env: buildEnv(),
      logger: createLogger('silent'),
      userRepository: {} as UserRepository,
      refreshSessionRepository: { listActiveForUser } as unknown as RefreshSessionRepository,
      recoveryDelivery: new InMemoryRecoveryDeliveryAdapter(),
    });
    const controller = new AuthController(authService);

    const headers: Record<string, string> = {};
    let statusCode = 0;
    let jsonBody: unknown;
    const req = {
      auth: {
        userId: '507f1f77bcf86cd799439011',
        sessionFamilyId: 'fam-1',
        credentialVersion: 1,
        user: {
          id: '507f1f77bcf86cd799439011',
          name: 'Alice',
          email: 'alice@example.com',
          isVerified: true,
          status: 'active' as const,
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        },
      },
    } as unknown as Request;
    const res = {
      locals: { validatedQuery: { page: 1, limit: 20 } },
      setHeader(k: string, v: string) {
        headers[k.toLowerCase()] = v;
      },
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(body: unknown) {
        jsonBody = body;
        return this;
      },
    } as unknown as Response;

    await controller.listSessions(req, res);

    expect(listActiveForUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: '507f1f77bcf86cd799439011',
        page: 1,
        limit: 20,
      }),
    );
    expect(headers['cache-control']).toBe('no-store');
    expect(headers.pragma).toBe('no-cache');
    expect(statusCode).toBe(200);
    expect(jsonBody).toEqual({
      success: true,
      message: 'Active sessions fetched successfully',
      data: {
        items: [
          {
            id: '675f4a8b9d32e1001c4b8f10',
            deviceLabel: 'Android device',
            lastUsedAt: '2026-12-09T05:00:00.000Z',
            isCurrent: true,
          },
          {
            id: '675f4a8b9d32e1001c4b8f11',
            deviceLabel: 'Unknown device',
            lastUsedAt: '2026-12-09T04:00:00.000Z',
            isCurrent: false,
          },
        ],
        page: {
          page: 1,
          limit: 20,
          total: 2,
          hasMore: false,
        },
      },
    });
  });
});
