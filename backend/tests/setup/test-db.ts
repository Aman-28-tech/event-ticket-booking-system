/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Manages the lifecycle, safety guards, and deterministic table truncation
 *    for the isolated PostgreSQL `?schema=test` integration database.
 * 2. Why This Design Is Optimal:
 *    Verifying both the `TEST_DATABASE_URL` connection parameter AND live SQL
 *    `current_schema() = 'test'` before issuing `TRUNCATE` makes it impossible
 *    for automated tests to accidentally wipe `public` development or seed rows.
 * 3. Invariants & Trade-offs:
 *    Requires `TEST_DATABASE_URL` to target `?schema=test`; executes truncation
 *    sequentially across test hooks (`fileParallelism: false` in Vitest config).
 */
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import { createPrismaClient } from '../../src/shared/database/prisma.client';

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

let testPrisma: PrismaClient | null = null;

function assertSafeTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error(
      'TEST_DATABASE_URL is required for PostgreSQL integration tests and must end with ?schema=test',
    );
  }
  const parsed = new URL(url);
  if (parsed.searchParams.get('schema') !== 'test') {
    throw new Error(
      `Refusing to run integration tests: TEST_DATABASE_URL schema must be "test", got "${parsed.searchParams.get('schema') ?? 'none'}"`,
    );
  }
  return url;
}

export function getTestPrisma(): PrismaClient {
  if (!testPrisma) {
    const safeUrl = assertSafeTestDatabaseUrl();
    testPrisma = createPrismaClient(safeUrl);
  }
  return testPrisma;
}

export async function resetTestDatabase(prisma: PrismaClient = getTestPrisma()): Promise<void> {
  const result = await prisma.$queryRaw<Array<{ schema: string }>>`
    SELECT current_schema() AS schema
  `;
  const activeSchema = result[0]?.schema;
  if (activeSchema !== 'test') {
    throw new Error(`Unsafe active schema "${activeSchema ?? 'unknown'}"; aborting TRUNCATE`);
  }

  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "test"."bookings", "test"."events", "test"."users" RESTART IDENTITY CASCADE',
  );
}

export async function disconnectTestDatabase(): Promise<void> {
  if (testPrisma) {
    await testPrisma.$disconnect();
    testPrisma = null;
  }
}
