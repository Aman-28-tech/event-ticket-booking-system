/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Provides the typed operational exception hierarchy (`AppError` and HTTP
 *    semantic subclasses) thrown by domain services and middleware.
 * 2. Why This Design Is Optimal:
 *    Decouples domain services from Express `Response` objects while still
 *    carrying precise HTTP status semantics, stable error codes, and optional
 *    structured validation details to the centralized error-handler boundary.
 * 3. Invariants & Trade-offs:
 *    Every `AppError` marks `isOperational = true` so the global error handler
 *    can distinguish safe domain rejections from unexpected internal faults.
 */
import { ErrorCodes, type ErrorCode } from './error-codes';

export interface ErrorDetail {
  readonly field: string;
  readonly message: string;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: readonly ErrorDetail[];
  public readonly isOperational = true;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details?: readonly ErrorDetail[],
  ) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class BadRequestError extends AppError {
  constructor(
    message: string,
    code: ErrorCode = ErrorCodes.VALIDATION_ERROR,
    details?: readonly ErrorDetail[],
  ) {
    super(400, code, message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(
    message = 'Authentication required',
    code: ErrorCode = ErrorCodes.UNAUTHORIZED,
  ) {
    super(401, code, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = 'You do not have permission to perform this action',
    code: ErrorCode = ErrorCodes.FORBIDDEN,
  ) {
    super(403, code, message);
  }
}

export class NotFoundError extends AppError {
  constructor(
    message: string,
    code: ErrorCode = ErrorCodes.NOT_FOUND,
  ) {
    super(404, code, message);
  }
}

export class ConflictError extends AppError {
  constructor(
    message: string,
    code: ErrorCode = ErrorCodes.CONFLICT,
  ) {
    super(409, code, message);
  }
}

export class TooManyRequestsError extends AppError {
  constructor(
    message = 'Too many authentication attempts. Please try again later.',
    code: ErrorCode = ErrorCodes.RATE_LIMITED,
  ) {
    super(429, code, message);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(
    message = 'Service temporarily unavailable',
    code: ErrorCode = ErrorCodes.DATABASE_UNAVAILABLE,
  ) {
    super(503, code, message);
  }
}
