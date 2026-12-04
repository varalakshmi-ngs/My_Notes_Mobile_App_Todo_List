import type { Response } from 'express';

export interface FieldErrorDetail {
  field: string;
  message: string;
}

export interface ApiSuccessEnvelope<T = unknown> {
  success: true;
  message: string;
  data?: T;
}

export interface ApiErrorEnvelope {
  success: false;
  message: string;
  error: {
    code: string;
    details?: FieldErrorDetail[];
  };
  requestId: string;
}

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details: FieldErrorDetail[] | undefined;
  public readonly isOperational: boolean;

  constructor(
    statusCode: number,
    message: string,
    code: string,
    details?: FieldErrorDetail[],
    isOperational = true,
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function sendSuccess<T>(
  res: Response,
  options: {
    statusCode?: number;
    message: string;
    data?: T;
  },
): Response {
  const statusCode = options.statusCode ?? 200;
  if (statusCode === 204) {
    return res.status(204).send();
  }

  const body: ApiSuccessEnvelope<T> = {
    success: true,
    message: options.message,
  };

  if (options.data !== undefined) {
    body.data = options.data;
  }

  return res.status(statusCode).json(body);
}

export function sendError(
  res: Response,
  options: {
    statusCode: number;
    message: string;
    code: string;
    requestId: string;
    details?: FieldErrorDetail[];
  },
): Response {
  const body: ApiErrorEnvelope = {
    success: false,
    message: options.message,
    error: {
      code: options.code,
      ...(options.details !== undefined && options.details.length > 0
        ? { details: options.details }
        : {}),
    },
    requestId: options.requestId,
  };

  return res.status(options.statusCode).json(body);
}
