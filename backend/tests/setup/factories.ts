/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Provides deterministic factory helpers for constructing users, events,
 *    and future/past UTC timestamps across unit and integration test suites.
 * 2. Why This Design Is Optimal:
 *    Centralizing builder defaults and unique sequence counters prevents brittle
 *    duplicate key collisions across tests and keeps test specs concise and readable.
 * 3. Invariants & Trade-offs:
 *    Generates unique normalized emails and event codes per call; assumes tests
 *    explicitly override fields relevant to the assertion under test.
 */
import { Prisma, type Event, type PrismaClient, type Role, type User } from '@prisma/client';
import bcrypt from 'bcryptjs';

let counter = 0;

function nextSeq(): number {
  counter += 1;
  return counter;
}

export function createFutureDate(daysAhead = 7): Date {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
}

export function createPastDate(hoursAgo = 4): Date {
  return new Date(Date.now() - hoursAgo * 60 * 60 * 1000);
}

export interface CreateUserOverrides {
  name?: string;
  email?: string;
  password?: string;
  role?: Role;
}

export async function seedTestUser(
  prisma: PrismaClient,
  overrides: CreateUserOverrides = {},
): Promise<User> {
  const seq = nextSeq();
  const passwordHash = await bcrypt.hash(overrides.password ?? 'Password123!', 4);
  return prisma.user.create({
    data: {
      name: overrides.name ?? `Test User ${seq}`,
      email: (overrides.email ?? `user${seq}@test.local`).toLowerCase(),
      passwordHash,
      role: overrides.role ?? 'USER',
    },
  });
}

export interface CreateEventOverrides {
  eventCode?: string;
  name?: string;
  venue?: string;
  category?: string;
  dateTime?: Date;
  ticketPrice?: string | number;
  seatsAvailable?: number;
}

export async function seedTestEvent(
  prisma: PrismaClient,
  overrides: CreateEventOverrides = {},
): Promise<Event> {
  const seq = nextSeq();
  return prisma.event.create({
    data: {
      eventCode: (overrides.eventCode ?? `EVT-TEST-${seq}`).toUpperCase(),
      name: overrides.name ?? `Test Concert ${seq}`,
      venue: overrides.venue ?? `Main Arena ${seq}`,
      category: (overrides.category ?? 'concert').toLowerCase(),
      dateTime: overrides.dateTime ?? createFutureDate(10),
      ticketPrice: new Prisma.Decimal(overrides.ticketPrice ?? '49.99'),
      seatsAvailable: overrides.seatsAvailable ?? 100,
    },
  });
}
