/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Exercises full HTTP booking, seat management, user isolation, price
 *    snapshotting, and cancellation invariants against real Supabase PostgreSQL
 *    (`?schema=test`).
 * 2. Why This Design Is Optimal:
 *    Verifies DB `CHECK` constraints, `DECIMAL(10,2)` immutable snapshots when
 *    admin edits ticket price later, strict owner-only cancellation (even
 *    blocking ADMIN on another user's booking), and pre-event cancellation gates.
 * 3. Invariants & Trade-offs:
 *    Truncates `test` schema before each spec for complete determinism.
 */
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { ErrorCodes } from '../../src/shared/errors/error-codes';
import { createFutureDate, createPastDate, seedTestEvent, seedTestUser } from '../setup/factories';
import { disconnectTestDatabase, getTestPrisma, resetTestDatabase } from '../setup/test-db';

describe('Bookings & Seats API (Integration - PostgreSQL test schema)', () => {
  const prisma = getTestPrisma();
  const app = createApp({ prisma });

  let adminToken = '';
  let userOneToken = '';
  let userTwoToken = '';
  let userOneId = '';
  let userTwoId = '';

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    await seedTestUser(prisma, {
      email: 'admin@bookings.test',
      password: 'Password123!',
      role: 'ADMIN',
    });
    const u1 = await seedTestUser(prisma, {
      email: 'user1@bookings.test',
      password: 'Password123!',
      role: 'USER',
    });
    const u2 = await seedTestUser(prisma, {
      email: 'user2@bookings.test',
      password: 'Password123!',
      role: 'USER',
    });
    userOneId = u1.id;
    userTwoId = u2.id;

    const [aLogin, u1Login, u2Login] = await Promise.all([
      request(app)
        .post('/api/auth/login')
        .send({ email: 'admin@bookings.test', password: 'Password123!' }),
      request(app)
        .post('/api/auth/login')
        .send({ email: 'user1@bookings.test', password: 'Password123!' }),
      request(app)
        .post('/api/auth/login')
        .send({ email: 'user2@bookings.test', password: 'Password123!' }),
    ]);

    adminToken = aLogin.body.data.token as string;
    userOneToken = u1Login.body.data.token as string;
    userTwoToken = u2Login.body.data.token as string;
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  describe('POST /api/events/:id/book', () => {
    it('books tickets atomically, snapshots price even if event price changes later, and decrements seats', async () => {
      const event = await seedTestEvent(prisma, {
        eventCode: 'EVT-BOOK-1',
        ticketPrice: '29.99',
        seatsAvailable: 10,
      });

      const res = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userOneToken}`)
        .send({ tickets: 3 });

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        id: expect.any(String),
        userId: userOneId,
        eventId: event.id,
        tickets: 3,
        unitPrice: '29.99',
        totalPrice: '89.97',
        status: 'CONFIRMED',
        cancelledAt: null,
        event: {
          id: event.id,
          eventCode: 'EVT-BOOK-1',
        },
      });

      const updatedEvent = await prisma.event.findUnique({ where: { id: event.id } });
      expect(updatedEvent?.seatsAvailable).toBe(7);

      // Admin raises ticket price later; existing booking total MUST remain immutable
      await request(app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ticketPrice: 99.0 });

      const myBookings = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userOneToken}`);
      expect(myBookings.status).toBe(200);
      expect(myBookings.body.data[0].unitPrice).toBe('29.99');
      expect(myBookings.body.data[0].totalPrice).toBe('89.97');
    });

    it('rejects 0, negative, decimal, string, or missing ticket counts with 400 without changing seats', async () => {
      const event = await seedTestEvent(prisma, { seatsAvailable: 10 });

      for (const badBody of [{ tickets: 0 }, { tickets: -3 }, { tickets: 1.5 }, { tickets: '2' }, {}]) {
        const res = await request(app)
          .post(`/api/events/${event.id}/book`)
          .set('Authorization', `Bearer ${userOneToken}`)
          .send(badBody);
        expect(res.status).toBe(400);
      }

      const after = await prisma.event.findUnique({ where: { id: event.id } });
      expect(after?.seatsAvailable).toBe(10);
    });

    it('rejects insufficient seats with 409 and past events with 409 without mutating seats', async () => {
      const lowSeatsEvent = await seedTestEvent(prisma, { seatsAvailable: 2 });
      const overRes = await request(app)
        .post(`/api/events/${lowSeatsEvent.id}/book`)
        .set('Authorization', `Bearer ${userOneToken}`)
        .send({ tickets: 5 });

      expect(overRes.status).toBe(409);
      expect(overRes.body.error.code).toBe(ErrorCodes.INSUFFICIENT_SEATS);
      const afterOver = await prisma.event.findUnique({ where: { id: lowSeatsEvent.id } });
      expect(afterOver?.seatsAvailable).toBe(2);

      const pastEvent = await seedTestEvent(prisma, {
        dateTime: createPastDate(2),
        seatsAvailable: 15,
      });
      const pastRes = await request(app)
        .post(`/api/events/${pastEvent.id}/book`)
        .set('Authorization', `Bearer ${userOneToken}`)
        .send({ tickets: 1 });

      expect(pastRes.status).toBe(409);
      expect(pastRes.body.error.code).toBe(ErrorCodes.EVENT_ALREADY_STARTED);

      const missingRes = await request(app)
        .post('/api/events/00000000-0000-4000-8000-999999999999/book')
        .set('Authorization', `Bearer ${userOneToken}`)
        .send({ tickets: 1 });
      expect(missingRes.status).toBe(404);
    });
  });

  describe('POST /api/events/:id/add-seats', () => {
    it('allows ADMIN to atomically add seats, rejects USER with 403 and invalid seats with 400', async () => {
      const event = await seedTestEvent(prisma, { seatsAvailable: 20 });

      const userDenied = await request(app)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', `Bearer ${userOneToken}`)
        .send({ seats: 50 });
      expect(userDenied.status).toBe(403);

      const badSeats = await request(app)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 0 });
      expect(badSeats.status).toBe(400);

      const okRes = await request(app)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ seats: 50 });
      expect(okRes.status).toBe(200);
      expect(okRes.body.data.seatsAvailable).toBe(70);
    });
  });

  describe('GET /api/bookings/me & POST /api/bookings/:id/cancel', () => {
    it('isolates /api/bookings/me per user and sorts newest first', async () => {
      const e1 = await seedTestEvent(prisma, { eventCode: 'EVT-ME-1', seatsAvailable: 10 });
      const e2 = await seedTestEvent(prisma, { eventCode: 'EVT-ME-2', seatsAvailable: 10 });

      await request(app)
        .post(`/api/events/${e1.id}/book`)
        .set('Authorization', `Bearer ${userOneToken}`)
        .send({ tickets: 1 });
      await request(app)
        .post(`/api/events/${e2.id}/book`)
        .set('Authorization', `Bearer ${userOneToken}`)
        .send({ tickets: 2 });
      await request(app)
        .post(`/api/events/${e1.id}/book`)
        .set('Authorization', `Bearer ${userTwoToken}`)
        .send({ tickets: 1 });

      const u1Bookings = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userOneToken}`);
      expect(u1Bookings.status).toBe(200);
      expect(u1Bookings.body.data).toHaveLength(2);
      expect(u1Bookings.body.data.every((b: { userId: string }) => b.userId === userOneId)).toBe(
        true,
      );
      expect(u1Bookings.body.data[0].event.eventCode).toBe('EVT-ME-2');

      const u2Bookings = await request(app)
        .get('/api/bookings/me')
        .set('Authorization', `Bearer ${userTwoToken}`);
      expect(u2Bookings.status).toBe(200);
      expect(u2Bookings.body.data).toHaveLength(1);
      expect(u2Bookings.body.data[0].userId).toBe(userTwoId);
    });

    it('enforces owner-only cancel (403 even for ADMIN), restores seats once, and blocks double-cancel (409)', async () => {
      const event = await seedTestEvent(prisma, { seatsAvailable: 10 });
      const bookRes = await request(app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', `Bearer ${userOneToken}`)
        .send({ tickets: 4 });
      const bookingId = bookRes.body.data.id as string;

      // Another user cannot cancel -> 403
      const otherUserCancel = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userTwoToken}`);
      expect(otherUserCancel.status).toBe(403);

      // Even ADMIN cannot cancel someone else's booking -> 403
      const adminCancel = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminCancel.status).toBe(403);

      // Owner cancels -> 200 and seats restored
      const ownerCancel = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userOneToken}`);
      expect(ownerCancel.status).toBe(200);
      expect(ownerCancel.body.data.status).toBe('CANCELLED');
      expect(ownerCancel.body.data.cancelledAt).toEqual(expect.any(String));

      const afterCancel = await prisma.event.findUnique({ where: { id: event.id } });
      expect(afterCancel?.seatsAvailable).toBe(10);

      // Second cancel fails with 409 and does NOT add seats again
      const secondCancel = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userOneToken}`);
      expect(secondCancel.status).toBe(409);
      expect(secondCancel.body.error.code).toBe(ErrorCodes.BOOKING_ALREADY_CANCELLED);

      const afterSecond = await prisma.event.findUnique({ where: { id: event.id } });
      expect(afterSecond?.seatsAvailable).toBe(10);
    });

    it('rejects cancellation if event has already started (409) and 404 if booking missing', async () => {
      const soonEvent = await seedTestEvent(prisma, {
        dateTime: createFutureDate(1),
        seatsAvailable: 5,
      });
      const bookRes = await request(app)
        .post(`/api/events/${soonEvent.id}/book`)
        .set('Authorization', `Bearer ${userOneToken}`)
        .send({ tickets: 2 });
      const bookingId = bookRes.body.data.id as string;

      // Move event into the past to simulate event start elapsed
      await prisma.event.update({
        where: { id: soonEvent.id },
        data: { dateTime: createPastDate(1) },
      });

      const lateCancel = await request(app)
        .post(`/api/bookings/${bookingId}/cancel`)
        .set('Authorization', `Bearer ${userOneToken}`);
      expect(lateCancel.status).toBe(409);
      expect(lateCancel.body.error.code).toBe(ErrorCodes.EVENT_ALREADY_STARTED);

      const missingCancel = await request(app)
        .post('/api/bookings/00000000-0000-4000-8000-999999999999/cancel')
        .set('Authorization', `Bearer ${userOneToken}`);
      expect(missingCancel.status).toBe(404);
      expect(missingCancel.body.error.code).toBe(ErrorCodes.BOOKING_NOT_FOUND);
    });
  });
});
