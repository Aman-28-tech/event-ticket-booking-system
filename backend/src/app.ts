/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Composes the Express application pipeline (security headers, CORS, JSON
 *    parsing, correlation IDs, health probe, domain routers, and error handling)
 *    without binding a TCP socket or managing process signals.
 * 2. Why This Design Is Optimal:
 *    Exporting a pure `createApp({ prisma })` factory separates HTTP transport
 *    wiring from process lifecycle (`server.ts`), allowing Supertest to execute
 *    requests directly in-process against an isolated `test`-schema client.
 * 3. Invariants & Trade-offs:
 *    Calls `getEnv()` on invocation so invalid environment config fails fast;
 *    enforces a `100kb` JSON payload limit and attaches `errorHandlerMiddleware` last.
 */
import type { PrismaClient } from '@prisma/client';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env';
import { createAuthRouter } from './modules/auth/auth.routes';
import { createBookingRouter } from './modules/bookings/booking.routes';
import { createEventRouter } from './modules/events/event.routes';
import { checkDatabaseHealth, getPrismaClient } from './shared/database/prisma.client';
import { ServiceUnavailableError } from './shared/errors/app-error';
import { ErrorCodes } from './shared/errors/error-codes';
import { sendSuccess } from './shared/http/api-response';
import { requestIdMiddleware } from './shared/http/request-id';
import {
  errorHandlerMiddleware,
  notFoundMiddleware,
} from './shared/middleware/error-handler.middleware';
import type { RateLimitOptions } from './shared/middleware/rate-limit.middleware';

export interface CreateAppOptions {
  readonly prisma?: PrismaClient;
  readonly authRateLimit?: RateLimitOptions;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const env = getEnv();
  const prisma = options.prisma ?? getPrismaClient();

  const app = express();
  app.disable('x-powered-by');
  app.use(requestIdMiddleware);
  app.use(helmet());

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins.includes('*') ? true : allowedOrigins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (_req, res, next) => {
    const healthy = await checkDatabaseHealth(prisma);
    if (!healthy) {
      next(
        new ServiceUnavailableError(
          'Database connectivity check failed',
          ErrorCodes.DATABASE_UNAVAILABLE,
        ),
      );
      return;
    }
    sendSuccess(res, { status: 'ok', database: 'connected' });
  });

  app.use('/api/auth', createAuthRouter(prisma, { rateLimit: options.authRateLimit }));
  app.use('/api/events', createEventRouter(prisma));
  app.use('/api', createBookingRouter(prisma));

  app.use(notFoundMiddleware);
  app.use(errorHandlerMiddleware);

  return app;
}
