import { z } from 'zod';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  checkPasswordPolicy,
} from '../utils/passwordPolicy.js';
import { parseAndNormalizePhone } from '../utils/phone.js';

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Valid email address is required')
  .max(254, 'Email must not exceed 254 characters');

const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Password must not exceed ${PASSWORD_MAX_LENGTH} characters`)
  .superRefine((value, ctx) => {
    const check = checkPasswordPolicy(value);
    if (!check.ok) {
      ctx.addIssue({ code: 'custom', message: check.message });
    }
  });

const requiredPhoneSchema = z
  .string({ error: 'Phone number is required' })
  .trim()
  .min(1, 'Phone number is required')
  .transform((raw, ctx) => {
    const parsed = parseAndNormalizePhone(raw);
    if (!parsed.ok) {
      ctx.addIssue({ code: 'custom', message: parsed.message });
      return z.NEVER;
    }
    return parsed.e164;
  });

export const registerBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(100, 'Name must not exceed 100 characters'),
    email: emailSchema,
    password: newPasswordSchema,
    phone: requiredPhoneSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    const check = checkPasswordPolicy(data.password, {
      email: data.email,
      name: data.name,
    });
    if (!check.ok) {
      ctx.addIssue({
        code: 'custom',
        path: ['password'],
        message: check.message,
      });
    }
  });

export const loginBodySchema = z
  .object({
    email: emailSchema,
    // Keep existing min(1) for sign-in so legacy accounts with older password lengths continue to work
    password: z
      .string()
      .min(1, 'Password is required')
      .max(PASSWORD_MAX_LENGTH, 'Password is too long'),
    deviceId: z
      .string()
      .trim()
      .min(1, 'deviceId cannot be empty')
      .max(128, 'deviceId must not exceed 128 characters')
      .optional(),
  })
  .strict();

export const refreshBodySchema = z
  .object({
    refreshToken: z
      .string()
      .trim()
      .min(32, 'Valid refreshToken is required')
      .max(256, 'Valid refreshToken is required'),
  })
  .strict();

export const logoutBodySchema = z
  .object({
    refreshToken: z
      .string()
      .trim()
      .min(32, 'Valid refreshToken is required')
      .max(256, 'Valid refreshToken is required'),
  })
  .strict();

export const forgotPasswordBodySchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const resetPasswordBodySchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(32, 'Valid recovery token is required')
      .max(256, 'Valid recovery token is required'),
    newPassword: newPasswordSchema,
  })
  .strict();

export const SESSION_LIST_DEFAULT_LIMIT = 20;
export const SESSION_LIST_MAX_LIMIT = 50;

export const listSessionsQuerySchema = z
  .object({
    page: z.coerce
      .number()
      .int('Page must be an integer')
      .min(1, 'Page must be at least 1')
      .default(1),
    limit: z.coerce
      .number()
      .int('Limit must be an integer')
      .min(1, 'Limit must be at least 1')
      .max(SESSION_LIST_MAX_LIMIT, `Limit must not exceed ${SESSION_LIST_MAX_LIMIT}`)
      .default(SESSION_LIST_DEFAULT_LIMIT),
  })
  .strict();

export type RegisterBodyInput = z.infer<typeof registerBodySchema>;
export type ListSessionsQueryInput = z.infer<typeof listSessionsQuerySchema>;
export type LoginBodyInput = z.infer<typeof loginBodySchema>;
export type RefreshBodyInput = z.infer<typeof refreshBodySchema>;
export type LogoutBodyInput = z.infer<typeof logoutBodySchema>;
export type ForgotPasswordBodyInput = z.infer<typeof forgotPasswordBodySchema>;
export type ResetPasswordBodyInput = z.infer<typeof resetPasswordBodySchema>;
