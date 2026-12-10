/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Exercises full HTTP auth flows, JWT verification, and RBAC enforcement
 *    against the Express app and isolated Supabase PostgreSQL `test` schema.
 * 2. Why This Design Is Optimal:
 *    Running Supertest directly against real PostgreSQL verifies unique email
 *    indexes, password hashing round-trips, mass-assignment stripping, and HTTP
 *    401/403 security boundaries end-to-end without mocks.
 * 3. Invariants & Trade-offs:
 *    Truncates `test` schema tables before each test to keep specs independent;
 *    also mounts a protected middleware harness to verify RBAC prior to Phase 3.
 */
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { getEnv } from '../../src/config/env';
import { ErrorCodes } from '../../src/shared/errors/error-codes';
import { sendSuccess } from '../../src/shared/http/api-response';
import { requestIdMiddleware } from '../../src/shared/http/request-id';
import { authenticate } from '../../src/shared/middleware/auth.middleware';
import { errorHandlerMiddleware } from '../../src/shared/middleware/error-handler.middleware';
import { requireRole } from '../../src/shared/middleware/rbac.middleware';
import { seedTestUser } from '../setup/factories';
import { disconnectTestDatabase, getTestPrisma, resetTestDatabase } from '../setup/test-db';

describe('Auth API & Security Middleware (Integration - PostgreSQL test schema)', () => {
  const prisma = getTestPrisma();
  const app = createApp({ prisma });

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('GET /api/health confirms PostgreSQL connectivity', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body).toEqual({
      success: true,
      data: {
        status: 'ok',
        database: 'connected',
      },
    });
  });

  describe('POST /api/auth/register', () => {
    it('creates a USER, normalizes email, omits passwordHash, and returns a signed JWT', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Aarav Sharma',
        email: 'Aarav@Example.COM',
        password: 'StrongPassword123!',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toEqual(expect.any(String));
      expect(res.body.data.user).toEqual({
        id: expect.any(String),
        name: 'Aarav Sharma',
        email: 'aarav@example.com',
        role: 'USER',
        createdAt: expect.any(String),
      });
      expect(res.body.data.user.passwordHash).toBeUndefined();

      const stored = await prisma.user.findUnique({ where: { email: 'aarav@example.com' } });
      expect(stored).not.toBeNull();
      expect(stored?.role).toBe('USER');
    });

    it('blocks role escalation attempts (client-supplied role: ADMIN stays USER)', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'Mallory',
        email: 'mallory@example.com',
        password: 'StrongPassword123!',
        role: 'ADMIN',
      });

      expect(res.status).toBe(201);
      expect(res.body.data.user.role).toBe('USER');

      const stored = await prisma.user.findUnique({ where: { email: 'mallory@example.com' } });
      expect(stored?.role).toBe('USER');
    });

    it('rejects duplicate email with 409 Conflict', async () => {
      await seedTestUser(prisma, { email: 'taken@example.com' });

      const res = await request(app).post('/api/auth/register').send({
        name: 'Duplicate',
        email: 'TAKEN@example.com',
        password: 'StrongPassword123!',
      });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe(ErrorCodes.EMAIL_ALREADY_EXISTS);
      expect(res.body.requestId).toEqual(expect.any(String));
    });

    it('rejects invalid input payloads with 400 VALIDATION_ERROR', async () => {
      const res = await request(app).post('/api/auth/register').send({
        name: 'A',
        email: 'not-an-email',
        password: '123',
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe(ErrorCodes.VALIDATION_ERROR);
      expect(Array.isArray(res.body.error.details)).toBe(true);
    });
  });

  describe('POST /api/auth/login', () => {
    it('logs in existing user and returns 200 with JWT and sanitized user', async () => {
      await request(app).post('/api/auth/register').send({
        name: 'Riya Verma',
        email: 'riya@example.com',
        password: 'StrongPassword123!',
      });

      const res = await request(app).post('/api/auth/login').send({
        email: 'RIYA@example.com',
        password: 'StrongPassword123!',
      });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toEqual(expect.any(String));
      expect(res.body.data.user.email).toBe('riya@example.com');
      expect(res.body.data.user.passwordHash).toBeUndefined();
    });

    it('returns identical 401 message for unknown email and wrong password', async () => {
      await seedTestUser(prisma, { email: 'known@example.com', password: 'CorrectPassword123!' });

      const unknownRes = await request(app).post('/api/auth/login').send({
        email: 'missing@example.com',
        password: 'CorrectPassword123!',
      });
      const wrongPassRes = await request(app).post('/api/auth/login').send({
        email: 'known@example.com',
        password: 'WrongPassword123!',
      });

      expect(unknownRes.status).toBe(401);
      expect(wrongPassRes.status).toBe(401);
      expect(unknownRes.body.error.code).toBe(ErrorCodes.INVALID_CREDENTIALS);
      expect(wrongPassRes.body.error.code).toBe(ErrorCodes.INVALID_CREDENTIALS);
      expect(unknownRes.body.error.message).toBe('Invalid email or password');
      expect(wrongPassRes.body.error.message).toBe('Invalid email or password');
    });
  });

  describe('Auth & RBAC Middleware Guards', () => {
    const guardedApp = express();
    guardedApp.use(requestIdMiddleware);
    guardedApp.get('/protected', authenticate, (req, res) => {
      sendSuccess(res, { user: req.user });
    });
    guardedApp.get('/admin-only', authenticate, requireRole('ADMIN'), (req, res) => {
      sendSuccess(res, { admin: req.user?.email });
    });
    guardedApp.use(errorHandlerMiddleware);

    it('rejects requests without Bearer token or with invalid/expired token with 401', async () => {
      const noHeader = await request(guardedApp).get('/protected');
      expect(noHeader.status).toBe(401);
      expect(noHeader.body.error.code).toBe(ErrorCodes.UNAUTHORIZED);

      const badToken = await request(guardedApp)
        .get('/protected')
        .set('Authorization', 'Bearer invalid.jwt.token');
      expect(badToken.status).toBe(401);

      const expiredToken = jwt.sign(
        { sub: '00000000-0000-4000-8000-000000000001', email: 'a@b.com', role: 'USER' },
        getEnv().JWT_SECRET,
        { expiresIn: -10 },
      );
      const expiredRes = await request(guardedApp)
        .get('/protected')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(expiredRes.status).toBe(401);
    });

    it('rejects standard USER on ADMIN route with 403 and allows ADMIN with 200', async () => {
      const regRes = await request(app).post('/api/auth/register').send({
        name: 'Regular User',
        email: 'regular@example.com',
        password: 'StrongPassword123!',
      });
      const userToken = regRes.body.data.token as string;

      const forbiddenRes = await request(guardedApp)
        .get('/admin-only')
        .set('Authorization', `Bearer ${userToken}`);
      expect(forbiddenRes.status).toBe(403);
      expect(forbiddenRes.body.error.code).toBe(ErrorCodes.FORBIDDEN);

      await seedTestUser(prisma, {
        email: 'admin@example.com',
        password: 'AdminPassword123!',
        role: 'ADMIN',
      });
      const adminLogin = await request(app).post('/api/auth/login').send({
        email: 'admin@example.com',
        password: 'AdminPassword123!',
      });
      const adminToken = adminLogin.body.data.token as string;

      const allowedRes = await request(guardedApp)
        .get('/admin-only')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(allowedRes.status).toBe(200);
      expect(allowedRes.body.data.admin).toBe('admin@example.com');
    });
  });

  describe('Auth Endpoint Rate Limiting', () => {
    it('enforces 429 RATE_LIMITED with Retry-After header after repeated auth attempts', async () => {
      const rateLimitedApp = createApp({
        prisma,
        authRateLimit: {
          maxRequests: 3,
          windowMs: 60_000,
        },
      });

      for (let attempt = 1; attempt <= 3; attempt += 1) {
        const res = await request(rateLimitedApp).post('/api/auth/login').send({
          email: 'bruteforce@example.com',
          password: 'WrongPassword123!',
        });
        expect(res.status).toBe(401);
        expect(res.headers['x-ratelimit-limit']).toBe('3');
        expect(res.headers['x-ratelimit-remaining']).toBe(String(3 - attempt));
      }

      const throttled = await request(rateLimitedApp).post('/api/auth/login').send({
        email: 'bruteforce@example.com',
        password: 'WrongPassword123!',
      });

      expect(throttled.status).toBe(429);
      expect(throttled.headers['x-ratelimit-remaining']).toBe('0');
      expect(Number(throttled.headers['retry-after'])).toBeGreaterThanOrEqual(1);
      expect(throttled.body.success).toBe(false);
      expect(throttled.body.error.code).toBe('RATE_LIMITED');
      expect(typeof throttled.body.requestId).toBe('string');
    });
  });
});
