/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Configures the Vitest test runner, environment loading, and coverage
 *    thresholds for backend unit and PostgreSQL integration suites.
 * 2. Why This Design Is Optimal:
 *    Disabling `fileParallelism` prevents separate integration test files from
 *    truncating the shared isolated `test` PostgreSQL schema mid-flight, while
 *    preserving intra-file `Promise.all` concurrency inside race-condition tests.
 * 3. Invariants & Trade-offs:
 *    Loads root `.env` automatically and isolates runs sequentially across
 *    files; trades a few seconds of cross-file parallelism for deterministic DB state.
 */
import path from 'node:path';
import dotenv from 'dotenv';
import { defineConfig } from 'vitest/config';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    fileParallelism: false,
    hookTimeout: 30000,
    testTimeout: 30000,
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/server.ts', 'src/**/*.schema.ts', 'src/shared/types/**'],
    },
  },
});
