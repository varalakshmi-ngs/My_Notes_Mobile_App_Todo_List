import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';
import { ApiError, type FieldErrorDetail } from '../utils/ApiError.js';

export interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const details: FieldErrorDetail[] = [];

    if (schemas.params !== undefined) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            field: `params.${issue.path.join('.') || 'root'}`,
            message: issue.message,
          });
        }
      } else {
        req.params = result.data as Request['params'];
      }
    }

    if (schemas.query !== undefined) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            field: `query.${issue.path.join('.') || 'root'}`,
            message: issue.message,
          });
        }
      } else {
        res.locals.validatedQuery = result.data;
      }
    }

    if (schemas.body !== undefined) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            field: `body.${issue.path.join('.') || 'root'}`,
            message: issue.message,
          });
        }
      } else {
        req.body = result.data;
      }
    }

    if (details.length > 0) {
      next(new ApiError(400, 'Request validation failed', 'VALIDATION_ERROR', details));
      return;
    }

    next();
  };
}
