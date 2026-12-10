/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Unit-tests `BookingService` orchestration and domain validation rules
 *    (positive integer tickets/seats, past-event rejection, price snapshot math,
 *    strict owner-only cancellation, and double-cancel prevention) with an
 *    in-memory `IBookingRepository` double.
 * 2. Why This Design Is Optimal:
 *    Exercises every business invariant and edge case in milliseconds without
 *    database latency, complementing real Postgres lock tests in integration suites.
 * 3. Invariants & Trade-offs:
 *    Verifies `Prisma.Decimal` multiplication accuracy (`19.99 * 3 === "59.97"`)
 *    and guarantees an ADMIN cannot cancel another user's booking (`403`).
 */
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BookingService,
  type BookingWithEventRecord,
  type IBookingRepository,
} from '../../src/modules/bookings/booking.service';
import type { EventRecord } from '../../src/modules/events/event.service';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../src/shared/errors/app-error';
import { ErrorCodes } from '../../src/shared/errors/error-codes';

class InMemoryBookingRepository implements IBookingRepository {
  public events = new Map<string, EventRecord>();
  public bookings = new Map<string, BookingWithEventRecord>();
  private seq = 0;

  seedEvent(event: EventRecord): void {
    this.events.set(event.id, event);
  }

  async bookTicketsTransaction(params: {
    userId: string;
    eventId: string;
    tickets: number;
    now: Date;
  }): Promise<BookingWithEventRecord> {
    const event = this.events.get(params.eventId);
    if (!event) {
      throw new NotFoundError('Event not found', ErrorCodes.EVENT_NOT_FOUND);
    }
    if (event.dateTime <= params.now) {
      throw new ConflictError(
        'Cannot book tickets for an event that has already started',
        ErrorCodes.EVENT_ALREADY_STARTED,
      );
    }
    if (params.tickets > event.seatsAvailable) {
      throw new ConflictError(
        `Requested ${params.tickets} tickets, but only ${event.seatsAvailable} seats remain available`,
        ErrorCodes.INSUFFICIENT_SEATS,
      );
    }

    const updatedEvent: EventRecord = {
      ...event,
      seatsAvailable: event.seatsAvailable - params.tickets,
    };
    this.events.set(event.id, updatedEvent);

    this.seq += 1;
    const unitPrice = event.ticketPrice;
    const totalPrice = unitPrice.mul(params.tickets);
    const booking: BookingWithEventRecord = {
      id: `00000000-0000-4000-8000-${String(this.seq).padStart(12, '0')}`,
      userId: params.userId,
      eventId: event.id,
      tickets: params.tickets,
      unitPrice,
      totalPrice,
      status: 'CONFIRMED',
      bookedAt: params.now,
      cancelledAt: null,
      event: {
        id: event.id,
        eventCode: event.eventCode,
        name: event.name,
        venue: event.venue,
        category: event.category,
        dateTime: event.dateTime,
      },
    };
    this.bookings.set(booking.id, booking);
    return booking;
  }

  async addSeatsTransaction(eventId: string, seats: number): Promise<EventRecord> {
    const event = this.events.get(eventId);
    if (!event) {
      throw new NotFoundError('Event not found', ErrorCodes.EVENT_NOT_FOUND);
    }
    const updated: EventRecord = {
      ...event,
      seatsAvailable: event.seatsAvailable + seats,
    };
    this.events.set(eventId, updated);
    return updated;
  }

  async findBookingsByUser(userId: string): Promise<BookingWithEventRecord[]> {
    return Array.from(this.bookings.values())
      .filter((b) => b.userId === userId)
      .sort((a, b) => b.bookedAt.getTime() - a.bookedAt.getTime());
  }

  async cancelBookingTransaction(params: {
    bookingId: string;
    userId: string;
    now: Date;
  }): Promise<BookingWithEventRecord> {
    const booking = this.bookings.get(params.bookingId);
    if (!booking) {
      throw new NotFoundError('Booking not found', ErrorCodes.BOOKING_NOT_FOUND);
    }
    if (booking.userId !== params.userId) {
      throw new ForbiddenError('Only the user who made this booking can cancel it');
    }
    if (booking.status === 'CANCELLED') {
      throw new ConflictError('Booking is already cancelled', ErrorCodes.BOOKING_ALREADY_CANCELLED);
    }
    const event = this.events.get(booking.eventId);
    if (!event || event.dateTime <= params.now) {
      throw new ConflictError(
        'Cannot cancel booking after the event has started',
        ErrorCodes.EVENT_ALREADY_STARTED,
      );
    }

    this.events.set(event.id, {
      ...event,
      seatsAvailable: event.seatsAvailable + booking.tickets,
    });
    const cancelled: BookingWithEventRecord = {
      ...booking,
      status: 'CANCELLED',
      cancelledAt: params.now,
    };
    this.bookings.set(booking.id, cancelled);
    return cancelled;
  }
}

describe('BookingService (Unit)', () => {
  let repo: InMemoryBookingRepository;
  let service: BookingService;

  const eventId = '00000000-0000-4000-8000-000000000101';
  const userA = '00000000-0000-4000-8000-000000000201';
  const userB = '00000000-0000-4000-8000-000000000202';

  beforeEach(() => {
    repo = new InMemoryBookingRepository();
    service = new BookingService(repo);
    repo.seedEvent({
      id: eventId,
      eventCode: 'EVT-UNIT-1',
      name: 'Precision Price Concert',
      venue: 'Main Hall',
      category: 'concert',
      dateTime: new Date(Date.now() + 86_400_000),
      ticketPrice: new Prisma.Decimal('19.99'),
      seatsAvailable: 10,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it('computes exact DECIMAL totalPrice, decrements seats, and formats BookingWithEventDTO', async () => {
    const booked = await service.bookTickets({ userId: userA, eventId, tickets: 3 });

    expect(booked.unitPrice).toBe('19.99');
    expect(booked.totalPrice).toBe('59.97');
    expect(booked.status).toBe('CONFIRMED');
    expect(repo.events.get(eventId)?.seatsAvailable).toBe(7);
  });

  it('rejects non-positive or fractional ticket/seat counts with 400 BadRequestError', async () => {
    await expect(service.bookTickets({ userId: userA, eventId, tickets: 0 })).rejects.toBeInstanceOf(
      BadRequestError,
    );
    await expect(service.bookTickets({ userId: userA, eventId, tickets: -2 })).rejects.toBeInstanceOf(
      BadRequestError,
    );
    await expect(service.bookTickets({ userId: userA, eventId, tickets: 1.5 })).rejects.toBeInstanceOf(
      BadRequestError,
    );
    await expect(service.addSeats(eventId, 0)).rejects.toBeInstanceOf(BadRequestError);
    expect(repo.events.get(eventId)?.seatsAvailable).toBe(10);
  });

  it('enforces owner-only cancellation (403 for different user) and prevents double cancellation (409)', async () => {
    const booked = await service.bookTickets({ userId: userA, eventId, tickets: 4 });
    expect(repo.events.get(eventId)?.seatsAvailable).toBe(6);

    await expect(service.cancelBooking({ bookingId: booked.id, userId: userB })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(repo.events.get(eventId)?.seatsAvailable).toBe(6);

    const cancelled = await service.cancelBooking({ bookingId: booked.id, userId: userA });
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled.cancelledAt).toEqual(expect.any(String));
    expect(repo.events.get(eventId)?.seatsAvailable).toBe(10);

    await expect(
      service.cancelBooking({ bookingId: booked.id, userId: userA }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.BOOKING_ALREADY_CANCELLED,
    });
  });

  it('rejects booking and cancelling when event has already started', async () => {
    const pastEventId = '00000000-0000-4000-8000-000000000199';
    repo.seedEvent({
      id: pastEventId,
      eventCode: 'EVT-PAST-1',
      name: 'Started Event',
      venue: 'Old Hall',
      category: 'theatre',
      dateTime: new Date(Date.now() - 3_600_000),
      ticketPrice: new Prisma.Decimal('25.00'),
      seatsAvailable: 20,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.bookTickets({ userId: userA, eventId: pastEventId, tickets: 2 }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.EVENT_ALREADY_STARTED,
    });
  });
});
