/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    HTTP transport adapter for `/api/auth/register` and `/api/auth/login`.
 *    Contains zero business logic, hashing, JWT signing, or Prisma imports.
 * 2. Why This Design Is Optimal:
 *    Delegates validated request DTOs to `AuthService` and serializes outputs
 *    through `sendSuccess`, forwarding async rejections directly to the global
 *    error-handler middleware via `next(err)`.
 * 3. Invariants & Trade-offs:
 *    Returns `201 Created` on registration and `200 OK` on login; assumes
 *    upstream `validate` middleware has parsed `req.body` into `RegisterDto`/`LoginDto`.
 */
import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/http/api-response';
import type { LoginDto, RegisterDto } from './auth.schema';
import type { AuthService } from './auth.service';

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  register = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payload = req.body as RegisterDto;
      const result = await this.authService.register(payload);
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payload = req.body as LoginDto;
      const result = await this.authService.login(payload);
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };
}
