/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Enforces role-based access control (`USER` vs `ADMIN`) after `authenticate`
 *    has bound `req.user`; contains zero database or token parsing logic.
 * 2. Why This Design Is Optimal:
 *    Separating role authorization into a declarative Express middleware keeps
 *    admin access policy visible at router declarations (`requireRole('ADMIN')`)
 *    and prevents accidental omission inside controller methods.
 * 3. Invariants & Trade-offs:
 *    Fails closed (`401` if unauthenticated, `403 FORBIDDEN` if role lacks
 *    permission); resource ownership rules remain in domain services.
 */
import type { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../errors/app-error';
import { ErrorCodes } from '../errors/error-codes';
import type { AuthenticatedPrincipal } from '../http/request-id';

export function requireRole(...allowedRoles: ReadonlyArray<AuthenticatedPrincipal['role']>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required', ErrorCodes.UNAUTHORIZED));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(
        new ForbiddenError(
          'You do not have permission to access this resource',
          ErrorCodes.FORBIDDEN,
        ),
      );
      return;
    }

    next();
  };
}
