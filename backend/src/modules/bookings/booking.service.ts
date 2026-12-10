/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Orchestrates booking, seat-addition, user booking history, and cancellation
 *    domain rules against an injected `IBookingRepository`. Contains zero
 *    Express or PrismaClient imports.
 * 2. Why This Design Is Optimal:
 *    Validates whole-number ticket/seat invariants directly in the domain layer
 *    (protecting non-HTTP callers and unit specs) and formats monetary fields
 *    via `Prisma.Decimal.toFixed(2)` to guarantee penny-exact serialization.
 * 3. Invariants & Trade-offs:
 *    Relies on `IBookingRepository` implementations to enforce `SELECT ... FOR
 *    UPDATE` atomicity under concurrency; assumes all DB timestamps are UTC.
 */
import { toEventDTO, type EventDTO, type EventRecord } from '../events/event.service';
import { BadRequestError } from '../../shared/errors/app-error';
import { ErrorCodes } from '../../shared/errors/error-codes';
import type { Prisma } from '@prisma/client';

export type BookingStatusValue = 'CONFIRMED' | 'CANCELLED';

export interface BookingEventSummaryRecord {
  readonly id: string;
  readonly eventCode: string;
  readonly name: string;
  readonly venue: string;
  readonly category: string;
  readonly dateTime: Date;
}

export interface BookingWithEventRecord {
  readonly id: string;
  readonly userId: string;
  readonly eventId: string;
  readonly tickets: number;
  readonly unitPrice: Prisma.Decimal;
  readonly totalPrice: Prisma.Decimal;
  readonly status: BookingStatusValue;
  readonly bookedAt: Date;
  readonly cancelledAt: Date | null;
  readonly event: BookingEventSummaryRecord;
}

export interface IBookingRepository {
  bookTicketsTransaction(params: {
    userId: string;
    eventId: string;
    tickets: number;
    now: Date;
  }): Promise<BookingWithEventRecord>;
  addSeatsTransaction(eventId: string, seats: number): Promise<EventRecord>;
  findBookingsByUser(userId: string): Promise<BookingWithEventRecord[]>;
  cancelBookingTransaction(params: {
    bookingId: string;
    userId: string;
    now: Date;
  }): Promise<BookingWithEventRecord>;
}

export interface BookingWithEventDTO {
  readonly id: string;
  readonly userId: string;
  readonly eventId: string;
  readonly tickets: number;
  readonly unitPrice: string;
  readonly totalPrice: string;
  readonly status: BookingStatusValue;
  readonly bookedAt: string;
  readonly cancelledAt: string | null;
  readonly event: {
    readonly id: string;
    readonly eventCode: string;
    readonly name: string;
    readonly venue: string;
    readonly category: string;
    readonly dateTime: string;
  };
}

function toBookingDTO(record: BookingWithEventRecord): BookingWithEventDTO {
  return {
    id: record.id,
    userId: record.userId,
    eventId: record.eventId,
    tickets: record.tickets,
    unitPrice: record.unitPrice.toFixed(2),
    totalPrice: record.totalPrice.toFixed(2),
    status: record.status,
    bookedAt: record.bookedAt.toISOString(),
    cancelledAt: record.cancelledAt ? record.cancelledAt.toISOString() : null,
    event: {
      id: record.event.id,
      eventCode: record.event.eventCode,
      name: record.event.name,
      venue: record.event.venue,
      category: record.event.category,
      dateTime: record.event.dateTime.toISOString(),
    },
  };
}

function assertPositiveWholeNumber(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1) {
    throw new BadRequestError(
      `${fieldName} must be a positive whole integer of at least 1`,
      ErrorCodes.VALIDATION_ERROR,
    );
  }
}

export class BookingService {
  constructor(private readonly bookingRepository: IBookingRepository) {}

  async bookTickets(params: {
    userId: string;
    eventId: string;
    tickets: number;
    now?: Date;
  }): Promise<BookingWithEventDTO> {
    assertPositiveWholeNumber(params.tickets, 'tickets');
    const created = await this.bookingRepository.bookTicketsTransaction({
      userId: params.userId,
      eventId: params.eventId,
      tickets: params.tickets,
      now: params.now ?? new Date(),
    });
    return toBookingDTO(created);
  }

  async addSeats(eventId: string, seats: number): Promise<EventDTO> {
    assertPositiveWholeNumber(seats, 'seats');
    const updatedEvent = await this.bookingRepository.addSeatsTransaction(eventId, seats);
    return toEventDTO(updatedEvent);
  }

  async getMyBookings(userId: string): Promise<BookingWithEventDTO[]> {
    const bookings = await this.bookingRepository.findBookingsByUser(userId);
    return bookings.map(toBookingDTO);
  }

  async cancelBooking(params: {
    bookingId: string;
    userId: string;
    now?: Date;
  }): Promise<BookingWithEventDTO> {
    const cancelled = await this.bookingRepository.cancelBookingTransaction({
      bookingId: params.bookingId,
      userId: params.userId,
      now: params.now ?? new Date(),
    });
    return toBookingDTO(cancelled);
  }
}
