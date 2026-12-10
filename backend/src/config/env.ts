/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Parses, validates, and freezes the backend runtime configuration contract
 *    from process environment variables. Contains zero business or HTTP logic.
 * 2. Why This Design Is Optimal:
 *    Fail-fast Zod schema parsing guarantees missing database URLs, weak JWT
 *    secrets (< 32 chars), or malformed ports halt startup immediately instead
 *    of failing unpredictably at runtime during live traffic.
 * 3. Invariants & Trade-offs:
 *    Exposes a pure `parseEnv` helper alongside cached `getEnv()` so pure unit
 *    tests can exercise config rules without requiring a live `.env` on disk.
 */
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

let envLoaded = false;

export function loadEnvFiles(): void {
  if (envLoaded) {
    return;
  }
  dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
  envLoaded = true;
}

const jwtDurationRegex = /^\d+(ms|s|m|h|d|w|y)$/;

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 characters for HS256 security'),
  JWT_EXPIRES_IN: z
    .string()
    .regex(jwtDurationRegex, 'JWT_EXPIRES_IN must be a valid duration such as 1d or 12h')
    .default('1d'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(14).default(12),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(30),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(86_400_000).default(900_000),
  DATABASE_URL: z
    .string()
    .url('DATABASE_URL must be a valid PostgreSQL connection URI'),
  DIRECT_URL: z
    .string()
    .url('DIRECT_URL must be a valid PostgreSQL connection URI')
    .optional(),
  TEST_DATABASE_URL: z
    .string()
    .url('TEST_DATABASE_URL must be a valid PostgreSQL connection URI')
    .optional(),
});

export type EnvConfig = Readonly<z.infer<typeof envSchema>>;

export function parseEnv(raw: NodeJS.ProcessEnv): EnvConfig {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return Object.freeze(result.data);
}

let cachedEnv: EnvConfig | null = null;

export function getEnv(): EnvConfig {
  if (cachedEnv) {
    return cachedEnv;
  }
  loadEnvFiles();
  cachedEnv = parseEnv(process.env);
  return cachedEnv;
}

export function resetEnvCacheForTest(): void {
  cachedEnv = null;
}
