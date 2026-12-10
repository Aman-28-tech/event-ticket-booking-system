/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Defines stable, machine-readable API error codes shared across domain
 *    services, middleware error mappers, tests, and the frontend client.
 * 2. Why This Design Is Optimal:
 *    Centralizing string constants prevents silent code drift between HTTP
 *    handlers, integration assertions, and UI error handling branches.
 * 3. Invariants & Trade-offs:
 *    Codes remain backward-compatible across versions; human-readable error
 *    messages may evolve independently without breaking programmatic checks.
 */
export const ErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_SEARCH_RANGE: 'INVALID_SEARCH_RANGE',
  UNAUTHORIZED: 'UNAUTHORIZED',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  EMAIL_ALREADY_EXISTS: 'EMAIL_ALREADY_EXISTS',
  DUPLICATE_EVENT_CODE: 'DUPLICATE_EVENT_CODE',
  EVENT_NOT_FOUND: 'EVENT_NOT_FOUND',
  BOOKING_NOT_FOUND: 'BOOKING_NOT_FOUND',
  INSUFFICIENT_SEATS: 'INSUFFICIENT_SEATS',
  EVENT_ALREADY_STARTED: 'EVENT_ALREADY_STARTED',
  BOOKING_ALREADY_CANCELLED: 'BOOKING_ALREADY_CANCELLED',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  DATABASE_UNAVAILABLE: 'DATABASE_UNAVAILABLE',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];
