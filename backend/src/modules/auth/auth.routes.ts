/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Wires `/api/auth/*` Express routes with Zod validation middlewares and
 *    composes the `PrismaAuthRepository -> AuthService -> AuthController` graph.
 * 2. Why This Design Is Optimal:
 *    Constructing the dependency graph inside a factory accepting `PrismaClient`
 *    lets production boot use the `public` pool while integration tests inject
 *    the isolated `?schema=test` client cleanly.
 * 3. Invariants & Trade-offs:
 *    Applies `validate({ body: ... })` prior to every controller handler so
 *    unvalidated payloads never reach domain services.
 */
import type { PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { getEnv } from '../../config/env';
import {
  createRateLimitMiddleware,
  type RateLimitOptions,
} from '../../shared/middleware/rate-limit.middleware';
import { validate } from '../../shared/middleware/validate.middleware';
import { AuthController } from './auth.controller';
import { PrismaAuthRepository } from './auth.repository';
import { loginSchema, registerSchema } from './auth.schema';
import { AuthService } from './auth.service';

export interface AuthRouterOptions {
  readonly rateLimit?: RateLimitOptions;
}

export function createAuthRouter(prisma: PrismaClient, options: AuthRouterOptions = {}): Router {
  const env = getEnv();
  const repository = new PrismaAuthRepository(prisma);
  const service = new AuthService(repository, {
    jwtSecret: env.JWT_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN,
    bcryptSaltRounds: env.BCRYPT_SALT_ROUNDS,
  });
  const controller = new AuthController(service);
  const authRateLimiter = createRateLimitMiddleware(
    options.rateLimit ?? {
      maxRequests: env.AUTH_RATE_LIMIT_MAX,
      windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
    },
  );

  const router = Router();
  router.use(authRateLimiter);
  router.post('/register', validate({ body: registerSchema }), controller.register);
  router.post('/login', validate({ body: loginSchema }), controller.login);
  return router;
}
