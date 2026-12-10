/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Verifies the `Authorization: Bearer <token>` JWT at the HTTP middleware
 *    boundary and attaches the authenticated principal to `req.user`.
 * 2. Why This Design Is Optimal:
 *    Validates both cryptographic signature/expiry (`jsonwebtoken`) and claim
 *    structure (`zod`) before route handlers run, guaranteeing controllers and
 *    services never handle raw or malformed token strings.
 * 3. Invariants & Trade-offs:
 *    Rejects missing, non-Bearer, expired, or structurally invalid tokens with
 *    `401 UNAUTHORIZED`; trades stateless token verification (no DB lookup per
 *    request) for low latency across high-concurrency ticket endpoints.
 */
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { getEnv } from '../../config/env';
import { UnauthorizedError } from '../errors/app-error';
import { ErrorCodes } from '../errors/error-codes';

const jwtClaimsSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email(),
  role: z.enum(['USER', 'ADMIN']),
});

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.header('authorization');
  if (!authHeader) {
    next(new UnauthorizedError('Missing Authorization header', ErrorCodes.UNAUTHORIZED));
    return;
  }

  const [scheme, token, ...rest] = authHeader.trim().split(/\s+/);
  if (scheme?.toLowerCase() !== 'bearer' || !token || rest.length > 0) {
    next(new UnauthorizedError('Invalid Authorization header format', ErrorCodes.UNAUTHORIZED));
    return;
  }

  try {
    const verified = jwt.verify(token, getEnv().JWT_SECRET, { algorithms: ['HS256'] });
    const parsed = jwtClaimsSchema.safeParse(verified);
    if (!parsed.success) {
      next(new UnauthorizedError('Invalid authentication token claims', ErrorCodes.UNAUTHORIZED));
      return;
    }

    req.user = {
      id: parsed.data.sub,
      email: parsed.data.email,
      role: parsed.data.role,
    };
    next();
  } catch {
    next(new UnauthorizedError('Invalid or expired authentication token', ErrorCodes.UNAUTHORIZED));
  }
}
