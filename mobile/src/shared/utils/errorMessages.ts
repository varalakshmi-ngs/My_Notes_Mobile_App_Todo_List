import type { NormalizedApiError } from '../types/api';

export type ErrorDomain =
  | 'auth_signin'
  | 'auth_register'
  | 'auth_recovery'
  | 'task'
  | 'reminder'
  | 'profile'
  | 'general';

export function logSanitizedApiError(
  context: string,
  error: NormalizedApiError,
): void {
  if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.warn(`[To-Do:${context}]`, {
      kind: error.kind,
      status: error.status,
      code: error.code,
      requestId: error.requestId,
    });
  }
}

export function mapApiErrorToSafeMessage(
  error: NormalizedApiError | null | undefined,
  domain: ErrorDomain = 'general',
): string {
  if (error === undefined || error === null) {
    return 'Couldn’t connect. Try again.';
  }

  logSanitizedApiError(domain, error);

  if (error.kind === 'network' || error.kind === 'timeout') {
    return 'Couldn’t connect. Try again.';
  }

  if (error.kind === 'cancelled') {
    return 'Request was cancelled.';
  }

  if (error.status === 429 || error.code === 'RATE_LIMITED') {
    return 'Too many attempts. Wait a moment and try again.';
  }

  if (domain === 'auth_signin') {
    if (error.status === 401 || error.code === 'INVALID_CREDENTIALS') {
      return 'Invalid email or password.';
    }
    if (error.status === 403 || error.code === 'ACCOUNT_INACTIVE') {
      return 'This account cannot be signed in right now.';
    }
    if (error.status === 400) {
      return 'Enter a valid email and password.';
    }
    if (error.code === 'SECURE_STORAGE_FAILED') {
      return 'Couldn’t save your session on this device. Try again.';
    }
    return 'Couldn’t sign in right now. Try again.';
  }

  if (domain === 'auth_register') {
    if (error.status === 409 || error.code === 'EMAIL_ALREADY_EXISTS') {
      return 'We couldn’t complete registration with these details. If you already have an account, sign in or reset your password.';
    }
    const phoneIssue = error.details?.find(d => d.field.includes('phone'));
    if (phoneIssue !== undefined) {
      return 'Enter a valid phone number.';
    }
    const passwordIssue = error.details?.find(d =>
      d.field.includes('password'),
    );
    if (passwordIssue !== undefined) {
      return passwordIssue.message;
    }
    const nameIssue = error.details?.find(d => d.field.includes('name'));
    if (nameIssue !== undefined) {
      return nameIssue.message;
    }
    const emailIssue = error.details?.find(d => d.field.includes('email'));
    if (emailIssue !== undefined) {
      return 'Enter a valid email address.';
    }
    if (error.status === 400) {
      return 'Check the highlighted fields and try again.';
    }
    return 'Couldn’t create your account right now. Try again.';
  }

  if (domain === 'auth_recovery') {
    if (error.code === 'INVALID_RESET_TOKEN') {
      return 'That recovery token is invalid or has expired. Request a new one.';
    }
    if (error.code === 'RECOVERY_UNAVAILABLE' || error.status === 503) {
      return 'Password recovery is currently unavailable. Try again later.';
    }
    const newPasswordIssue = error.details?.find(d =>
      d.field.includes('newPassword'),
    );
    if (newPasswordIssue !== undefined) {
      return newPasswordIssue.message;
    }
    if (error.status === 400) {
      return 'Check your entry and try again.';
    }
    return 'Couldn’t process your request. Try again.';
  }

  if (domain === 'task') {
    if (error.status === 409 || error.code === 'VERSION_CONFLICT') {
      return 'This task changed. Reload the latest version.';
    }
    if (error.status === 404 || error.code === 'TASK_NOT_FOUND') {
      return 'This task could not be found.';
    }
    if (error.status === 400 || error.status === 422) {
      return (
        error.details?.[0]?.message ?? 'Check the task fields and try again.'
      );
    }
    return 'Couldn’t update task. Try again.';
  }

  if (domain === 'reminder') {
    if (error.status === 409 || error.code === 'VERSION_CONFLICT') {
      return 'This reminder changed. Reload the latest version.';
    }
    if (error.status === 404 || error.code === 'REMINDER_NOT_FOUND') {
      return 'This reminder could not be found.';
    }
    if (error.status === 400 || error.status === 422) {
      return (
        error.details?.[0]?.message ??
        'Check the reminder schedule and try again.'
      );
    }
    return 'Couldn’t update reminder. Try again.';
  }

  if (domain === 'profile') {
    return 'Couldn’t refresh account details. Try again.';
  }

  if (error.status !== undefined && error.status >= 500) {
    return 'Something went wrong on our side. Try again.';
  }

  return 'Something went wrong. Try again.';
}
