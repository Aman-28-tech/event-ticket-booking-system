/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Serializes standardized JSON success and error envelopes at the HTTP
 *    transport boundary; contains zero business logic or persistence imports.
 * 2. Why This Design Is Optimal:
 *    Enforces a uniform `{ success, data }` and `{ success, error, requestId }`
 *    contract across all 11 API endpoints so frontend clients and automated
 *    tests parse responses predictably.
 * 3. Invariants & Trade-offs:
 *    Guarantees every error envelope attaches the active `requestId` for rapid
 *    log correlation while omitting undefined optional fields cleanly.
 */
import type { Response } from 'express';
import type { ErrorDetail } from '../errors/app-error';
import type { ErrorCode } from '../errors/error-codes';

export interface SuccessEnvelope<T> {
  readonly success: true;
  readonly data: T;
}

export interface ErrorEnvelope {
  readonly success: false;
  readonly error: {
    readonly code: ErrorCode;
    readonly message: string;
    readonly details?: readonly ErrorDetail[];
  };
  readonly requestId: string;
}

export function sendSuccess<T>(res: Response, data: T, statusCode = 200): void {
  const payload: SuccessEnvelope<T> = {
    success: true,
    data,
  };
  res.status(statusCode).json(payload);
}

export function sendError(
  res: Response,
  statusCode: number,
  code: ErrorCode,
  message: string,
  requestId: string,
  details?: readonly ErrorDetail[],
): void {
  const payload: ErrorEnvelope = {
    success: false,
    error: {
      code,
      message,
      ...(details && details.length > 0 ? { details } : {}),
    },
    requestId,
  };
  res.status(statusCode).json(payload);
}
