import { z } from 'zod';
import { DEVICE_PLATFORMS, PUSH_PROVIDERS } from '../models/DevicePushToken.model.js';

export const registerPushTokenBodySchema = z
  .object({
    deviceId: z
      .string()
      .trim()
      .min(1, 'deviceId is required')
      .max(128, 'deviceId must not exceed 128 characters')
      .regex(/^[A-Za-z0-9._:-]+$/, 'deviceId contains invalid characters'),
    platform: z.enum(DEVICE_PLATFORMS),
    provider: z.enum(PUSH_PROVIDERS),
    token: z
      .string()
      .trim()
      .min(16, 'Push token must be at least 16 characters')
      .max(4096, 'Push token must not exceed 4096 characters'),
    appVersion: z
      .string()
      .trim()
      .max(64, 'appVersion must not exceed 64 characters')
      .optional()
      .transform((v) => (v !== undefined && v.length > 0 ? v : null)),
  })
  .strict();

export const deviceIdParamsSchema = z
  .object({
    deviceId: z
      .string()
      .trim()
      .min(1, 'deviceId is required')
      .max(128, 'deviceId must not exceed 128 characters')
      .regex(/^[A-Za-z0-9._:-]+$/, 'deviceId contains invalid characters'),
  })
  .strict();

export type RegisterPushTokenBodyInput = z.infer<typeof registerPushTokenBodySchema>;
