import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { authorizeAuthenticatedUser, requireAuthUserId } from '../../src/middleware/authorize.js';
import { ApiError } from '../../src/utils/ApiError.js';

function makeAuth(status: 'active' | 'suspended' | 'deleted') {
  const now = new Date().toISOString();
  return {
    userId: '507f1f77bcf86cd799439011',
    sessionFamilyId: 'fam-123',
    credentialVersion: 1,
    user: {
      id: '507f1f77bcf86cd799439011',
      name: 'Test User',
      email: 'test@example.com',
      isVerified: true,
      status,
      createdAt: now,
      updatedAt: now,
    },
  };
}

describe('authorize middleware', () => {
  it('passes through when req.auth has an active user', () => {
    const req = { auth: makeAuth('active') } as unknown as Request;
    const res = {} as Response;
    const next = vi.fn() as unknown as NextFunction;

    authorizeAuthenticatedUser(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(requireAuthUserId(req)).toBe('507f1f77bcf86cd799439011');
  });

  it('rejects unauthenticated requests with 401 UNAUTHENTICATED', () => {
    const req = {} as Request;
    const res = {} as Response;
    const next = vi.fn<(err?: unknown) => void>();

    authorizeAuthenticatedUser(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0]?.[0];
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).statusCode).toBe(401);
    expect((err as ApiError).code).toBe('UNAUTHENTICATED');

    expect(() => requireAuthUserId(req)).toThrowError(ApiError);
  });

  it('rejects suspended or deleted accounts with 403 ACCOUNT_INACTIVE', () => {
    for (const status of ['suspended', 'deleted'] as const) {
      const req = { auth: makeAuth(status) } as unknown as Request;
      const res = {} as Response;
      const next = vi.fn<(err?: unknown) => void>();

      authorizeAuthenticatedUser(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      const err = next.mock.calls[0]?.[0];
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).statusCode).toBe(403);
      expect((err as ApiError).code).toBe('ACCOUNT_INACTIVE');
    }
  });
});
