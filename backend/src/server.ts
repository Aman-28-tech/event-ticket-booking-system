/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Process entrypoint responsible solely for validating runtime config,
 *    verifying initial database reachability, binding the HTTP listener, and
 *    coordinating graceful shutdown on `SIGTERM`/`SIGINT`.
 * 2. Why This Design Is Optimal:
 *    Separating `server.ts` from `app.ts` keeps Express testable without open
 *    ports while ensuring live deployments drain in-flight HTTP requests and
 *    release Supabase PgBouncer connections cleanly during container restarts.
 * 3. Invariants & Trade-offs:
 *    Exits non-zero immediately on invalid environment variables or failed port
 *    binding; forces termination after 10 seconds if sockets refuse to drain.
 */
import { getEnv } from './config/env';
import { logger } from './config/logger';
import { createApp } from './app';
import { checkDatabaseHealth, disconnectPrisma, getPrismaClient } from './shared/database/prisma.client';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const prisma = getPrismaClient();

  const dbReady = await checkDatabaseHealth(prisma);
  if (!dbReady) {
    logger.warn('Database health check failed on startup; HTTP server will report 503 on /api/health');
  }

  const app = createApp({ prisma });
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'server_listening');
  });

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'shutdown_initiated');
    const forceTimer = setTimeout(() => {
      logger.error('shutdown_timeout_forced_exit');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, 'http_server_close_error');
      }
      await disconnectPrisma();
      logger.info('shutdown_complete');
      process.exit(closeErr ? 1 : 0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

void bootstrap();
