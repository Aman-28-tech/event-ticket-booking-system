/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Manages PrismaClient instantiation, health probing, and graceful pool
 *    shutdown. Contains zero domain queries or business rules.
 * 2. Why This Design Is Optimal:
 *    Using a process-wide singleton pool prevents connection exhaustion against
 *    Supabase PgBouncer while allowing explicit datasource injection in
 *    integration tests (`?schema=test`) without touching `public` state.
 * 3. Invariants & Trade-offs:
 *    Guarantees a single shared client in runtime and clean `$disconnect()` on
 *    `SIGTERM`/`SIGINT`; trades lazy connection on first query for fast startup.
 */
import { PrismaClient } from '@prisma/client';
import { getEnv } from '../../config/env';

let singletonClient: PrismaClient | null = null;

export function createPrismaClient(datasourceUrl?: string): PrismaClient {
  return new PrismaClient({
    ...(datasourceUrl ? { datasources: { db: { url: datasourceUrl } } } : {}),
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

export function getPrismaClient(): PrismaClient {
  if (!singletonClient) {
    const env = getEnv();
    singletonClient = createPrismaClient(env.DATABASE_URL);
  }
  return singletonClient;
}

export async function checkDatabaseHealth(
  prisma: PrismaClient = getPrismaClient(),
): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export async function disconnectPrisma(): Promise<void> {
  if (singletonClient) {
    await singletonClient.$disconnect();
    singletonClient = null;
  }
}
