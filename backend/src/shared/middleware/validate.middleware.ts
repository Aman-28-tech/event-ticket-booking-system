/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Enforces declarative Zod schema validation across Express `body`, `query`,
 *    and `params` at the HTTP transport boundary before controllers execute.
 * 2. Why This Design Is Optimal:
 *    Validating and normalizing payloads (trimming strings, lowercasing emails,
 *    coercing numeric filters) in one middleware eliminates defensive parsing
 *    boilerplate inside controllers and prevents malformed inputs reaching SQL.
 * 3. Invariants & Trade-offs:
 *    Overwrites `req.body`, `req.query`, and `req.params` with parsed Zod output
 *    so unknown keys (e.g., client-supplied `role`) are stripped automatically.
 */
import type { NextFunction, Request, Response } from 'express';
import { type ZodIssue, type ZodTypeAny } from 'zod';
import { BadRequestError, type ErrorDetail } from '../errors/app-error';
import { ErrorCodes } from '../errors/error-codes';

export interface ValidationSchemas {
  readonly body?: ZodTypeAny;
  readonly query?: ZodTypeAny;
  readonly params?: ZodTypeAny;
}

function mapIssues(prefix: string, issues: readonly ZodIssue[]): ErrorDetail[] {
  return issues.map((issue) => ({
    field: [prefix, ...issue.path.map(String)].filter(Boolean).join('.'),
    message: issue.message,
  }));
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const details: ErrorDetail[] = [];

    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        details.push(...mapIssues('params', parsed.error.issues));
      } else {
        req.params = parsed.data as Request['params'];
      }
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        details.push(...mapIssues('query', parsed.error.issues));
      } else {
        req.query = parsed.data as Request['query'];
      }
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        details.push(...mapIssues('body', parsed.error.issues));
      } else {
        req.body = parsed.data;
      }
    }

    if (details.length > 0) {
      next(new BadRequestError('Request validation failed', ErrorCodes.VALIDATION_ERROR, details));
      return;
    }

    next();
  };
}
