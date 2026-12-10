/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Assigns or propagates an `X-Request-Id` correlation header, binds a
 *    request-scoped Pino child logger, and logs request completion metrics.
 * 2. Why This Design Is Optimal:
 *    Attaching a unique correlation ID to every request/response and log line
 *    lets operators trace a failed booking or concurrency timeout across API
 *    logs and client error envelopes without logging sensitive payloads.
 * 3. Invariants & Trade-offs:
 *    Sanitizes client-supplied `X-Request-Id` length/characters before echoing
 *    to prevent header injection, falling back to `crypto.randomUUID()`.
 */
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { logger } from '../../config/logger';

export interface AuthenticatedPrincipal {
  readonly id: string;
  readonly email: string;
  readonly role: 'USER' | 'ADMIN';
}

declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string;
    log?: Logger;
    user?: AuthenticatedPrincipal;
  }
}

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

export function getRequestId(req: Request): string {
  return req.requestId ?? 'unknown-request-id';
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const requestId =
    incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID();

  req.requestId = requestId;
  req.log = logger.child({ requestId });
  res.setHeader('X-Request-Id', requestId);

  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    req.log?.info(
      {
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Number(durationMs.toFixed(2)),
      },
      'http_request_completed',
    );
  });

  next();
}
