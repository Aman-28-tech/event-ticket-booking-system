/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Configures the centralized structured JSON logger (`pino`) with sensitive
 *    field redaction; performs no HTTP routing or database operations.
 * 2. Why This Design Is Optimal:
 *    Structured JSON logs paired with `X-Request-Id` correlation enable fast
 *    request tracing in production log aggregators while redacting Bearer JWTs
 *    and passwords prevents credential leakage in telemetry streams.
 * 3. Invariants & Trade-offs:
 *    Defaults to `silent` during `NODE_ENV=test` (unless `LOG_LEVEL` is set)
 *    to keep Vitest output focused on test assertions without noisy logs.
 */
import pino, { type Logger } from 'pino';

const nodeEnv = process.env.NODE_ENV ?? 'development';
const resolvedLevel =
  nodeEnv === 'test'
    ? (process.env.TEST_LOG_LEVEL ?? 'silent')
    : (process.env.LOG_LEVEL ?? 'info');

export const logger: Logger = pino({
  level: resolvedLevel,
  base: {
    service: 'event-ticket-booking-api',
    env: nodeEnv,
  },
  redact: {
    paths: [
      'req.headers.authorization',
      'headers.authorization',
      '*.password',
      '*.passwordHash',
      '*.token',
    ],
    censor: '[REDACTED]',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
