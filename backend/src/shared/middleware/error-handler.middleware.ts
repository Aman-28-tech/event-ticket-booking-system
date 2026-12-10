/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Centralizes translation of typed `AppError` exceptions, Zod validation
 *    failures, malformed JSON bodies, JWT errors, and Prisma constraint errors
 *    into sanitized HTTP JSON error envelopes.
 * 2. Why This Design Is Optimal:
 *    Keeping error serialization in a single Express terminal middleware guarantees
 *    consistent API error shapes, prevents internal SQL or stack-trace leakage,
 *    and maps database race conflicts (`P2002`, `P2025`) deterministically.
 * 3. Invariants & Trade-offs:
 *    Never exposes raw `Error.stack` or Prisma metadata to clients; logs full
 *    diagnostics server-side with the active `X-Request-Id` for debugging.
 */
import { Prisma } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../../config/logger';
import { AppError } from '../errors/app-error';
import { ErrorCodes } from '../errors/error-codes';
import { sendError } from '../http/api-response';
import { getRequestId } from '../http/request-id';

function isMalformedJsonError(err: unknown): err is SyntaxError & { status?: number } {
  return err instanceof SyntaxError && 'body' in err;
}

function mapPrismaError(
  err: Prisma.PrismaClientKnownRequestError,
  res: Response,
  requestId: string,
): boolean {
  if (err.code === 'P2002') {
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(',') : '';
    if (target.includes('email')) {
      sendError(
        res,
        409,
        ErrorCodes.EMAIL_ALREADY_EXISTS,
        'An account with this email already exists',
        requestId,
      );
      return true;
    }
    if (target.includes('event_code') || target.includes('eventCode')) {
      sendError(
        res,
        409,
        ErrorCodes.DUPLICATE_EVENT_CODE,
        'An event with this event code already exists',
        requestId,
      );
      return true;
    }
    sendError(res, 409, ErrorCodes.CONFLICT, 'Resource conflict occurred', requestId);
    return true;
  }

  if (err.code === 'P2025') {
    sendError(res, 404, ErrorCodes.NOT_FOUND, 'Requested resource was not found', requestId);
    return true;
  }

  return false;
}

export function notFoundMiddleware(req: Request, res: Response): void {
  sendError(
    res,
    404,
    ErrorCodes.NOT_FOUND,
    `Route ${req.method} ${req.originalUrl} not found`,
    getRequestId(req),
  );
}

export function errorHandlerMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = getRequestId(req);
  const log = req.log ?? logger;

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      log.error({ err }, 'operational_server_error');
    } else {
      log.warn({ code: err.code, statusCode: err.statusCode }, err.message);
    }
    sendError(res, err.statusCode, err.code, err.message, requestId, err.details);
    return;
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.map(String).join('.'),
      message: issue.message,
    }));
    sendError(res, 400, ErrorCodes.VALIDATION_ERROR, 'Request validation failed', requestId, details);
    return;
  }

  if (isMalformedJsonError(err)) {
    sendError(res, 400, ErrorCodes.VALIDATION_ERROR, 'Malformed JSON request body', requestId);
    return;
  }

  if (err instanceof Error && (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError')) {
    sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Invalid or expired authentication token', requestId);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (mapPrismaError(err, res, requestId)) {
      return;
    }
  }

  log.error({ err }, 'unhandled_unexpected_error');
  sendError(
    res,
    500,
    ErrorCodes.INTERNAL_SERVER_ERROR,
    'An unexpected internal error occurred',
    requestId,
  );
}
