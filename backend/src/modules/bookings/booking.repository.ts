/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Executes atomic PostgreSQL ACID transactions (`prisma.$transaction`) with
 *    pessimistic `SELECT ... FOR UPDATE` row-level locking for ticket booking,
 *    seat replenishment, and owner-scoped booking cancellation.
 * 2. Why This Design Is Optimal:
 *    - Booking locks the target `events` row (`FOR UPDATE`) prior to reading
 *      `seats_available`, making overselling mathematically impossible even
 *      under parallel HTTP bursts.
 *    - Cancellation enforces canonical parent-before-child lock ordering
 *      (`events` then `bookings`) to eliminate lock-inversion deadlocks with
 *      concurrent event updates/deletions, while `status === 'CONFIRMED'` check
 *      under lock prevents double-refund races.
 * 3. Invariants & Trade-offs:
 *    Configures `{ maxWait: 15000, timeout: 20000 }` on interactive transactions
 *    so high-contention bursts wait cleanly over WAN latency instead of hitting
 *    Prisma's 5s default timeout; computes currency strictly via `Prisma.Decimal`.
 */
import { Prisma, type PrismaClient } from '@prisma/client';
import type { EventRecord } from '../events/event.service';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error';
import { ErrorCodes } from '../../shared/errors/error-codes';
import type {
  BookingStatusValue,
  BookingWithEventRecord,
  IBookingRepository,
} from './booking.service';

interface LockedEventRow {
  readonly id: string;
  readonly date_time: Date | string;
  readonly ticket_price: Prisma.Decimal | string | number;
  readonly seats_available: number;
}

interface LockedBookingRow {
  readonly id: string;
  readonly user_id: string;
  readonly tickets: number;
  readonly status: string;
}

const TRANSACTION_OPTIONS = {
  maxWait: 15_000,
  timeout: 20_000,
} as const;

const EVENT_SUMMARY_SELECT = {
  id: true,
  eventCode: true,
  name: true,
  venue: true,
  category: true,
  dateTime: true,
} as const;

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export class PrismaBookingRepository implements IBookingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async bookTicketsTransaction(params: {
    userId: string;
    eventId: string;
    tickets: number;
    now: Date;
  }): Promise<BookingWithEventRecord> {
    return this.prisma.$transaction(async (tx) => {
      const lockedEvents = await tx.$queryRaw<LockedEventRow[]>`
        SELECT id, date_time, ticket_price, seats_available
        FROM events
        WHERE id = ${params.eventId}::uuid
        FOR UPDATE
      `;

      const eventRow = lockedEvents[0];
      if (!eventRow) {
        throw new NotFoundError('Event not found', ErrorCodes.EVENT_NOT_FOUND);
      }

      const eventDate = toDate(eventRow.date_time);
      if (eventDate.getTime() <= params.now.getTime()) {
        throw new ConflictError(
          'Cannot book tickets for an event that has already started',
          ErrorCodes.EVENT_ALREADY_STARTED,
        );
      }

      if (params.tickets > eventRow.seats_available) {
        throw new ConflictError(
          `Requested ${params.tickets} tickets, but only ${eventRow.seats_available} seats remain available`,
          ErrorCodes.INSUFFICIENT_SEATS,
        );
      }

      const unitPrice = new Prisma.Decimal(eventRow.ticket_price);
      const totalPrice = unitPrice.mul(params.tickets);

      await tx.event.update({
        where: { id: params.eventId },
        data: {
          seatsAvailable: { decrement: params.tickets },
        },
      });

      const booking = await tx.booking.create({
        data: {
          userId: params.userId,
          eventId: params.eventId,
          tickets: params.tickets,
          unitPrice,
          totalPrice,
          status: 'CONFIRMED',
          bookedAt: params.now,
        },
        include: {
          event: { select: EVENT_SUMMARY_SELECT },
        },
      });

      return {
        ...booking,
        status: booking.status as BookingStatusValue,
      };
    }, TRANSACTION_OPTIONS);
  }

  async addSeatsTransaction(eventId: string, seats: number): Promise<EventRecord> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM events WHERE id = ${eventId}::uuid FOR UPDATE
      `;
      if (!locked[0]) {
        throw new NotFoundError('Event not found', ErrorCodes.EVENT_NOT_FOUND);
      }

      return tx.event.update({
        where: { id: eventId },
        data: {
          seatsAvailable: { increment: seats },
        },
      });
    }, TRANSACTION_OPTIONS);
  }

  async findBookingsByUser(userId: string): Promise<BookingWithEventRecord[]> {
    const rows = await this.prisma.booking.findMany({
      where: { userId },
      orderBy: { bookedAt: 'desc' },
      include: {
        event: { select: EVENT_SUMMARY_SELECT },
      },
    });
    return rows.map((row) => ({
      ...row,
      status: row.status as BookingStatusValue,
    }));
  }

  async cancelBookingTransaction(params: {
    bookingId: string;
    userId: string;
    now: Date;
  }): Promise<BookingWithEventRecord> {
    return this.prisma.$transaction(async (tx) => {
      const bookingRef = await tx.booking.findUnique({
        where: { id: params.bookingId },
        select: { id: true, eventId: true },
      });

      if (!bookingRef) {
        throw new NotFoundError('Booking not found', ErrorCodes.BOOKING_NOT_FOUND);
      }

      // Canonical parent-before-child lock order (`events` -> `bookings`) eliminates deadlocks.
      const lockedEvents = await tx.$queryRaw<Array<{ id: string; date_time: Date | string }>>`
        SELECT id, date_time
        FROM events
        WHERE id = ${bookingRef.eventId}::uuid
        FOR UPDATE
      `;

      const lockedBookings = await tx.$queryRaw<LockedBookingRow[]>`
        SELECT id, user_id, tickets, status::text AS status
        FROM bookings
        WHERE id = ${params.bookingId}::uuid
        FOR UPDATE
      `;

      const lockedEvent = lockedEvents[0];
      const lockedBooking = lockedBookings[0];

      if (!lockedEvent || !lockedBooking) {
        throw new NotFoundError('Booking not found', ErrorCodes.BOOKING_NOT_FOUND);
      }

      if (lockedBooking.user_id !== params.userId) {
        throw new ForbiddenError(
          'Only the user who made this booking can cancel it',
          ErrorCodes.FORBIDDEN,
        );
      }

      if (lockedBooking.status === 'CANCELLED') {
        throw new ConflictError(
          'Booking is already cancelled',
          ErrorCodes.BOOKING_ALREADY_CANCELLED,
        );
      }

      const eventDate = toDate(lockedEvent.date_time);
      if (eventDate.getTime() <= params.now.getTime()) {
        throw new ConflictError(
          'Cannot cancel booking after the event has started',
          ErrorCodes.EVENT_ALREADY_STARTED,
        );
      }

      await tx.event.update({
        where: { id: bookingRef.eventId },
        data: {
          seatsAvailable: { increment: lockedBooking.tickets },
        },
      });

      const updated = await tx.booking.update({
        where: { id: params.bookingId },
        data: {
          status: 'CANCELLED',
          cancelledAt: params.now,
        },
        include: {
          event: { select: EVENT_SUMMARY_SELECT },
        },
      });

      return {
        ...updated,
        status: updated.status as BookingStatusValue,
      };
    }, TRANSACTION_OPTIONS);
  }
}
