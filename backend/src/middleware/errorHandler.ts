import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { ApiError, sendError } from '../utils/ApiError.js';

interface BodyParserError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

function isBodyParserError(err: unknown): err is BodyParserError {
  return err instanceof Error;
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new ApiError(404, `Route not found: ${req.method} ${req.path}`, 'NOT_FOUND'));
}

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const requestId = req.requestId ?? 'unknown';

    if (res.headersSent) {
      logger.error({ requestId, err }, 'Error occurred after headers were already sent');
      return;
    }

    if (err instanceof ApiError) {
      if (err.statusCode >= 500) {
        logger.error(
          { requestId, code: err.code, statusCode: err.statusCode, err },
          'Operational server error',
        );
      }
      sendError(res, {
        statusCode: err.statusCode,
        message: err.message,
        code: err.code,
        requestId,
        ...(err.details !== undefined ? { details: err.details } : {}),
      });
      return;
    }

    if (isBodyParserError(err)) {
      if (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413) {
        sendError(res, {
          statusCode: 413,
          message: 'Request body exceeds allowed size limit',
          code: 'PAYLOAD_TOO_LARGE',
          requestId,
        });
        return;
      }

      if (
        err.type === 'entity.parse.failed' ||
        (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400))
      ) {
        sendError(res, {
          statusCode: 400,
          message: 'Malformed JSON request body',
          code: 'INVALID_JSON',
          requestId,
        });
        return;
      }
    }

    logger.error(
      {
        requestId,
        method: req.method,
        path: req.path,
        err,
      },
      'Unhandled error',
    );

    sendError(res, {
      statusCode: 500,
      message: 'Internal server error',
      code: 'INTERNAL_ERROR',
      requestId,
    });
  };
}
