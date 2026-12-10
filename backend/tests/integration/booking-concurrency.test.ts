/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Stress-tests real PostgreSQL `SELECT ... FOR UPDATE` row-level locking
 *    under parallel HTTP bursts (`Promise.all`) against the isolated `test` schema.
 * 2. Why This Design Is Optimal:
 *    Unit tests and sequential HTTP calls cannot detect check-then-act race
 *    conditions; simultaneous Supertest storms prove zero overselling and
 *    single-winner double-cancel invariants against live PostgreSQL locks.
 * 3. Invariants & Trade-offs:
 *    Exercises bounded bursts (`6–10` concurrent requests) to stay comfortably
 *    within Supabase session pool limits while reliably inducing row contention.
 */
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { ErrorCodes } from '../../src/shared/errors/error-codes';
import { seedTestEvent, seedTestUser } from '../setup/factories';
import { disconnectTestDatabase, getTestPrisma, resetTestDatabase } from '../setup/test-db';

describe('Booking Concurrency & Race-Condition Guarantees (PostgreSQL test schema)', () => {
  const prisma = getTestPrisma();
  const app = createApp({ prisma });

  let userToken = '';

  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await resetTestDatabase(prisma);
    await seedTestUser(prisma, {
      email: 'racer@concurrency.test',
      password: 'Password123!',
      role: 'USER',
    });
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'racer@concurrency.test', password: 'Password123!' });
    userToken = login.body.data.token as string;
  });

  afterAll(async () => {
    await disconnectTestDatabase();
  });

  it('prevents overselling when 10 parallel requests compete for the last 3 seats', async () => {
    const event = await seedTestEvent(prisma, {
      eventCode: 'EVT-RACE-3',
      seatsAvailable: 3,
      ticketPrice: '50.00',
    });

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post(`/api/events/${event.id}/book`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({ tickets: 1 }),
      ),
    );

    const created = responses.filter((r) => r.status === 201);
    const rejected = responses.filter((r) => r.status === 409);

    expect(created).toHaveLength(3);
    expect(rejected).toHaveLength(7);
    expect(rejected.every((r) => r.body.error.code === ErrorCodes.INSUFFICIENT_SEATS)).toBe(true);

    const dbEvent = await prisma.event.findUnique({ where: { id: event.id } });
    expect(dbEvent?.seatsAvailable).toBe(0);

    const bookingCount = await prisma.booking.count({
      where: { eventId: event.id, status: 'CONFIRMED' },
    });
    expect(bookingCount).toBe(3);
  });

  it('allows at most 1 winner when 4 parallel requests each request 3 seats out of 5 available', async () => {
    const event = await seedTestEvent(prisma, {
      eventCode: 'EVT-RACE-5',
      seatsAvailable: 5,
    });

    const responses = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app)
          .post(`/api/events/${event.id}/book`)
          .set('Authorization', `Bearer ${userToken}`)
          .send({ tickets: 3 }),
      ),
    );

    const created = responses.filter((r) => r.status === 201);
    const rejected = responses.filter((r) => r.status === 409);

    expect(created).toHaveLength(1);
    expect(rejected).toHaveLength(3);

    const dbEvent = await prisma.event.findUnique({ where: { id: event.id } });
    expect(dbEvent?.seatsAvailable).toBe(2);
  });

  it('prevents double-refund when 6 parallel requests attempt to cancel the same booking simultaneously', async () => {
    const event = await seedTestEvent(prisma, {
      eventCode: 'EVT-CANCEL-RACE',
      seatsAvailable: 10,
    });

    const bookRes = await request(app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ tickets: 4 });
    expect(bookRes.status).toBe(201);
    const bookingId = bookRes.body.data.id as string;

    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(app)
          .post(`/api/bookings/${bookingId}/cancel`)
          .set('Authorization', `Bearer ${userToken}`),
      ),
    );

    const succeeded = responses.filter((r) => r.status === 200);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(1);
    expect(conflicts).toHaveLength(5);
    expect(
      conflicts.every((r) => r.body.error.code === ErrorCodes.BOOKING_ALREADY_CANCELLED),
    ).toBe(true);

    const dbEvent = await prisma.event.findUnique({ where: { id: event.id } });
    expect(dbEvent?.seatsAvailable).toBe(10);
  });
});
