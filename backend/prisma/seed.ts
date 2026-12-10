/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Populates an idempotent baseline dataset (Admin account, Demo User account,
 *    and realistic upcoming events across categories) into the target database.
 *    Contains zero Express or HTTP transport dependencies.
 * 2. Why This Design Is Optimal:
 *    Using `upsert` keyed by unique `email` and `eventCode` guarantees running
 *    `npm run prisma:seed` repeatedly never crashes on duplicates or corrupts
 *    existing bookings.
 * 3. Invariants & Trade-offs:
 *    Reads optional `SEED_ADMIN_*` and `SEED_USER_*` overrides from `.env`
 *    while falling back to clearly documented local-demo credentials; never
 *    hardcodes production secrets.
 */
import path from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const prisma = new PrismaClient();

function daysFromNow(days: number, hourUtc: number): Date {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date;
}

async function main(): Promise<void> {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@eventbook.dev').trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'AdminPass123!';
  const userEmail = (process.env.SEED_USER_EMAIL ?? 'user@eventbook.dev').trim().toLowerCase();
  const userPassword = process.env.SEED_USER_PASSWORD ?? 'UserPass123!';

  const [adminHash, userHash] = await Promise.all([
    bcrypt.hash(adminPassword, 10),
    bcrypt.hash(userPassword, 10),
  ]);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: { name: 'StagePass Admin', passwordHash: adminHash, role: 'ADMIN' },
    create: {
      name: 'StagePass Admin',
      email: adminEmail,
      passwordHash: adminHash,
      role: 'ADMIN',
    },
  });

  await prisma.user.upsert({
    where: { email: userEmail },
    update: { name: 'Aarav Sharma', passwordHash: userHash, role: 'USER' },
    create: {
      name: 'Aarav Sharma',
      email: userEmail,
      passwordHash: userHash,
      role: 'USER',
    },
  });

  const sampleEvents = [
    {
      eventCode: 'EVT-2027-SYMP',
      name: 'Midnight Symphony Orchestra',
      venue: 'NCPA Tata Theatre, Mumbai',
      category: 'concert',
      dateTime: daysFromNow(12, 14),
      ticketPrice: new Prisma.Decimal('85.00'),
      seatsAvailable: 120,
    },
    {
      eventCode: 'EVT-2027-CLOUD',
      name: 'Distributed Systems & Cloud Summit',
      venue: 'Bengaluru International Convention Centre',
      category: 'conference',
      dateTime: daysFromNow(21, 4),
      ticketPrice: new Prisma.Decimal('149.50'),
      seatsAvailable: 250,
    },
    {
      eventCode: 'EVT-2027-DERBY',
      name: 'Premier City Football Derby',
      venue: 'Kanteerava Stadium, Bengaluru',
      category: 'sports',
      dateTime: daysFromNow(8, 13),
      ticketPrice: new Prisma.Decimal('59.99'),
      seatsAvailable: 8,
    },
    {
      eventCode: 'EVT-2027-HAMLET',
      name: 'Modern Hamlet: Stage Revival',
      venue: 'Prithvi Theatre, Juhu',
      category: 'theatre',
      dateTime: daysFromNow(16, 13),
      ticketPrice: new Prisma.Decimal('42.00'),
      seatsAvailable: 45,
    },
    {
      eventCode: 'EVT-2027-INDIE',
      name: 'Neon Horizon Indie Festival',
      venue: 'Mahalaxmi Lawns, Pune',
      category: 'concert',
      dateTime: daysFromNow(30, 12),
      ticketPrice: new Prisma.Decimal('69.00'),
      seatsAvailable: 0,
    },
    {
      eventCode: 'EVT-2027-AIENG',
      name: 'Production AI Engineering Forum',
      venue: 'HICC Novotel, Hyderabad',
      category: 'conference',
      dateTime: daysFromNow(40, 5),
      ticketPrice: new Prisma.Decimal('199.00'),
      seatsAvailable: 90,
    },
  ];

  for (const evt of sampleEvents) {
    await prisma.event.upsert({
      where: { eventCode: evt.eventCode },
      update: {
        name: evt.name,
        venue: evt.venue,
        category: evt.category,
        dateTime: evt.dateTime,
        ticketPrice: evt.ticketPrice,
        seatsAvailable: evt.seatsAvailable,
      },
      create: evt,
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
    process.stdout.write('Seed completed successfully.\n');
  })
  .catch(async (err: unknown) => {
    process.stderr.write(`Seed failed: ${String(err)}\n`);
    await prisma.$disconnect();
    process.exit(1);
  });
