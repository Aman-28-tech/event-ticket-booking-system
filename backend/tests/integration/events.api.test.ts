/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Exercises full HTTP lifecycle for `/api/events/*` (admin CRUD, RBAC,
 *    unique eventCode enforcement, upcoming-only listing, and multi-criteria
 *    search) against the isolated Supabase PostgreSQL `test` schema.
 * 2. Why This Design Is Optimal:
 *    Validates real PostgreSQL `TIMESTAMPTZ`, `DECIMAL(10,2)`, `ILIKE`, and
 *    unique constraint enforcement end-to-end through Express and Prisma.
 * 3. Invariants & Trade-offs:
 *    Resets `test` tables before every spec and uses signed tokens from real
 *    registered/seeded users to test both authentication (`401`) and RBAC (`403`).
 */
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { ErrorCodes } from '../../src/shared/errors/error-codes';
import { createFutureDate, createPastDate, seedTestEvent, seedTestUser } from '../setup/factories';
import { disconnectTestDatabase, getTestPrisma, resetTestDatabase } from '../setup/test-db';

describe('Events API (Integration - PostgreSQL test schema)', () => {
  const prisma = getTestPrisma();
  const app = createApp({ prisma });

  let adminToken = '';
  let userToken = '';

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    await seedTestUser(prisma, {
      email: 'admin@events.test',
      password: 'Password123!',
      role: 'ADMIN',
    });
    await seedTestUser(prisma, {
      email: 'user@events.test',
      password: 'Password123!',
      role: 'USER',
    });

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@events.test', password: 'Password123!' });
    const userLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'user@events.test', password: 'Password123!' });

    adminToken = adminLogin.body.data.token as string;
    userToken = userLogin.body.data.token as string;
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('requires authentication for all /api/events endpoints (401 without token)', async () => {
    const listRes = await request(app).get('/api/events');
    const searchRes = await request(app).get('/api/events/search?name=rock');
    const createRes = await request(app).post('/api/events').send({});

    expect(listRes.status).toBe(401);
    expect(searchRes.status).toBe(401);
    expect(createRes.status).toBe(401);
  });

  describe('POST /api/events', () => {
    it('allows ADMIN to create an event and normalizes code, category, and DECIMAL price', async () => {
      const futureIso = createFutureDate(14).toISOString();
      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: ' evt-rock-2026 ',
          name: 'Symphony Rock Night',
          venue: 'Palace Grounds, Bengaluru',
          category: 'Concert',
          dateTime: futureIso,
          ticketPrice: 79.5,
          seatsAvailable: 300,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        id: expect.any(String),
        eventCode: 'EVT-ROCK-2026',
        name: 'Symphony Rock Night',
        venue: 'Palace Grounds, Bengaluru',
        category: 'concert',
        ticketPrice: '79.50',
        seatsAvailable: 300,
      });
    });

    it('rejects standard USER with 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          eventCode: 'EVT-FORBIDDEN',
          name: 'Unauthorized Event',
          venue: 'Hall',
          category: 'concert',
          dateTime: createFutureDate(5).toISOString(),
          ticketPrice: 25,
          seatsAvailable: 10,
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe(ErrorCodes.FORBIDDEN);
    });

    it('rejects duplicate eventCode with 409 DUPLICATE_EVENT_CODE', async () => {
      await seedTestEvent(prisma, { eventCode: 'EVT-UNIQUE-1' });

      const res = await request(app)
        .post('/api/events')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          eventCode: 'evt-unique-1',
          name: 'Duplicate Code Event',
          venue: 'Hall',
          category: 'conference',
          dateTime: createFutureDate(5).toISOString(),
          ticketPrice: 50,
          seatsAvailable: 100,
        });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe(ErrorCodes.DUPLICATE_EVENT_CODE);
    });
  });

  describe('GET /api/events', () => {
    it('returns only upcoming events sorted chronologically ascending', async () => {
      await seedTestEvent(prisma, {
        eventCode: 'EVT-PAST',
        name: 'Yesterday Show',
        dateTime: createPastDate(5),
      });
      await seedTestEvent(prisma, {
        eventCode: 'EVT-LATER',
        name: 'Next Month Show',
        dateTime: createFutureDate(30),
      });
      await seedTestEvent(prisma, {
        eventCode: 'EVT-SOON',
        name: 'Next Week Show',
        dateTime: createFutureDate(3),
      });

      const res = await request(app)
        .get('/api/events')
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.data.map((e: { eventCode: string }) => e.eventCode)).toEqual([
        'EVT-SOON',
        'EVT-LATER',
      ]);
    });
  });

  describe('GET /api/events/search', () => {
    beforeEach(async () => {
      await seedTestEvent(prisma, {
        eventCode: 'EVT-TECH-BLR',
        name: 'Cloud Native Summit',
        venue: 'Bengaluru Convention Center',
        category: 'conference',
        dateTime: new Date('2027-01-15T09:00:00.000Z'),
        ticketPrice: '120.00',
      });
      await seedTestEvent(prisma, {
        eventCode: 'EVT-JAZZ-MUM',
        name: 'Midnight Jazz Quartet',
        venue: 'NCPA Theatre, Mumbai',
        category: 'concert',
        dateTime: new Date('2027-01-20T19:00:00.000Z'),
        ticketPrice: '45.00',
      });
      await seedTestEvent(prisma, {
        eventCode: 'EVT-HAMLET',
        name: 'Modern Hamlet',
        venue: 'Prithvi Theatre, Mumbai',
        category: 'theatre',
        dateTime: new Date('2027-02-05T18:30:00.000Z'),
        ticketPrice: '30.00',
      });
    });

    it('filters by name, venue, category, date range, price range, and combined criteria', async () => {
      const byName = await request(app)
        .get('/api/events/search?name=jazz')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byName.status).toBe(200);
      expect(byName.body.data.map((e: { eventCode: string }) => e.eventCode)).toEqual([
        'EVT-JAZZ-MUM',
      ]);

      const byVenueAndCategory = await request(app)
        .get('/api/events/search?venue=mumbai&category=THEATRE')
        .set('Authorization', `Bearer ${userToken}`);
      expect(byVenueAndCategory.status).toBe(200);
      expect(byVenueAndCategory.body.data.map((e: { eventCode: string }) => e.eventCode)).toEqual([
        'EVT-HAMLET',
      ]);

      const byPriceAndDate = await request(app)
        .get(
          '/api/events/search?minPrice=40&maxPrice=150&startDate=2027-01-01&endDate=2027-01-25',
        )
        .set('Authorization', `Bearer ${userToken}`);
      expect(byPriceAndDate.status).toBe(200);
      expect(byPriceAndDate.body.data.map((e: { eventCode: string }) => e.eventCode)).toEqual([
        'EVT-TECH-BLR',
        'EVT-JAZZ-MUM',
      ]);
    });

    it('rejects minPrice > maxPrice and startDate > endDate with 400 INVALID_SEARCH_RANGE', async () => {
      const badPrice = await request(app)
        .get('/api/events/search?minPrice=100&maxPrice=20')
        .set('Authorization', `Bearer ${userToken}`);
      expect(badPrice.status).toBe(400);
      expect(badPrice.body.error.code).toBe(ErrorCodes.INVALID_SEARCH_RANGE);

      const badDate = await request(app)
        .get('/api/events/search?startDate=2027-03-10&endDate=2027-03-01')
        .set('Authorization', `Bearer ${userToken}`);
      expect(badDate.status).toBe(400);
      expect(badDate.body.error.code).toBe(ErrorCodes.INVALID_SEARCH_RANGE);
    });
  });

  describe('PUT /api/events/:id & DELETE /api/events/:id', () => {
    it('allows ADMIN update keeping own eventCode, rejects colliding code with 409, and handles 404', async () => {
      const e1 = await seedTestEvent(prisma, { eventCode: 'EVT-A', name: 'Original Name' });
      await seedTestEvent(prisma, { eventCode: 'EVT-B', name: 'Other Event' });

      const keepOwnCode = await request(app)
        .put(`/api/events/${e1.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ eventCode: 'evt-a', name: 'Updated Name', ticketPrice: 99.95 });
      expect(keepOwnCode.status).toBe(200);
      expect(keepOwnCode.body.data.name).toBe('Updated Name');
      expect(keepOwnCode.body.data.ticketPrice).toBe('99.95');

      const collide = await request(app)
        .put(`/api/events/${e1.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ eventCode: 'EVT-B' });
      expect(collide.status).toBe(409);
      expect(collide.body.error.code).toBe(ErrorCodes.DUPLICATE_EVENT_CODE);

      const notFound = await request(app)
        .put('/api/events/00000000-0000-4000-8000-999999999999')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ name: 'Missing' });
      expect(notFound.status).toBe(404);
      expect(notFound.body.error.code).toBe(ErrorCodes.EVENT_NOT_FOUND);
    });

    it('rejects non-admin update/delete with 403 and allows ADMIN delete (200 / 404)', async () => {
      const event = await seedTestEvent(prisma, { eventCode: 'EVT-DEL' });

      const userUpdate = await request(app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Blocked' });
      expect(userUpdate.status).toBe(403);

      const userDelete = await request(app)
        .delete(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(userDelete.status).toBe(403);

      const adminDelete = await request(app)
        .delete(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminDelete.status).toBe(200);
      expect(adminDelete.body.data).toEqual({ deleted: true, id: event.id });

      const missingDelete = await request(app)
        .delete(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(missingDelete.status).toBe(404);
      expect(missingDelete.body.error.code).toBe(ErrorCodes.EVENT_NOT_FOUND);
    });
  });
});
