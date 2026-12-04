import { z } from 'zod';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  validateNewPassword,
} from './passwordPolicy';
import { parsePhoneWithCountry } from './phoneUtils';

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address')
  .max(254, 'Email must not exceed 254 characters');

const newPasswordSchema = z
  .string()
  .min(
    PASSWORD_MIN_LENGTH,
    `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
  )
  .max(
    PASSWORD_MAX_LENGTH,
    `Password must not exceed ${PASSWORD_MAX_LENGTH} characters`,
  )
  .superRefine((value, ctx) => {
    const check = validateNewPassword(value);
    if (!check.ok) {
      ctx.addIssue({ code: 'custom', message: check.message });
    }
  });

export const loginFormSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, 'Password is required')
    .max(PASSWORD_MAX_LENGTH, 'Password is too long'),
});

export const registerFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(100, 'Full name must not exceed 100 characters'),
    email: emailSchema,
    countryCode: z.string().min(1),
    phone: z.string().trim().min(1, 'Phone number is required'),
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .superRefine((data, ctx) => {
    const phoneCheck = parsePhoneWithCountry(data.phone, data.countryCode);
    if (!phoneCheck.ok) {
      ctx.addIssue({
        code: 'custom',
        path: ['phone'],
        message: phoneCheck.message,
      });
    }

    const pwCheck = validateNewPassword(data.password, { email: data.email });
    if (!pwCheck.ok) {
      ctx.addIssue({
        code: 'custom',
        path: ['password'],
        message: pwCheck.message,
      });
    }

    if (
      data.confirmPassword.length > 0 &&
      data.password !== data.confirmPassword
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'Passwords do not match',
      });
    }
  });

export const forgotPasswordFormSchema = z.object({
  email: emailSchema,
});

export const resetPasswordFormSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(32, 'Enter the full recovery token')
      .max(256, 'Recovery token is too long'),
    newPassword: newPasswordSchema,
    confirmNewPassword: z.string().min(1, 'Confirm your new password'),
  })
  .superRefine((data, ctx) => {
    if (
      data.confirmNewPassword.length > 0 &&
      data.newPassword !== data.confirmNewPassword
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmNewPassword'],
        message: 'Passwords do not match',
      });
    }
  });

export type LoginFormValues = z.infer<typeof loginFormSchema>;
export type RegisterFormValues = z.infer<typeof registerFormSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordFormSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;
