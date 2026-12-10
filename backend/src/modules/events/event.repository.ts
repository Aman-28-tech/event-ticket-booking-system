/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Owns all Prisma queries and parameterized search filters for `Event`
 *    records, mapping Prisma constraint errors (`P2002`, `P2025`) to typed
 *    domain exceptions.
 * 2. Why This Design Is Optimal:
 *    Implements `IEventRepository` with Prisma `Decimal` arithmetic and
 *    indexed `date_time`, `category`, and `ticket_price` predicates so
 *    `EventService` stays database-agnostic while queries use PostgreSQL indexes.
 * 3. Invariants & Trade-offs:
 *    All search filters use safe parameterized Prisma operators (zero raw string
 *    interpolation) and chronological ascending ordering (`dateTime: 'asc'`).
 */
import { Prisma, type PrismaClient } from '@prisma/client';
import { ConflictError, NotFoundError } from '../../shared/errors/app-error';
import { ErrorCodes } from '../../shared/errors/error-codes';
import type {
  CreateEventRecordInput,
  EventRecord,
  EventSearchQuery,
  IEventRepository,
  UpdateEventRecordInput,
} from './event.service';

export class PrismaEventRepository implements IEventRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: CreateEventRecordInput): Promise<EventRecord> {
    try {
      return await this.prisma.event.create({
        data: {
          eventCode: input.eventCode,
          name: input.name,
          venue: input.venue,
          category: input.category,
          dateTime: input.dateTime,
          ticketPrice: new Prisma.Decimal(input.ticketPrice),
          seatsAvailable: input.seatsAvailable,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError(
          'An event with this event code already exists',
          ErrorCodes.DUPLICATE_EVENT_CODE,
        );
      }
      throw err;
    }
  }

  async findById(id: string): Promise<EventRecord | null> {
    return this.prisma.event.findUnique({ where: { id } });
  }

  async findByEventCode(eventCode: string): Promise<EventRecord | null> {
    return this.prisma.event.findUnique({ where: { eventCode } });
  }

  async listUpcoming(now: Date): Promise<EventRecord[]> {
    return this.prisma.event.findMany({
      where: {
        dateTime: { gt: now },
      },
      orderBy: { dateTime: 'asc' },
    });
  }

  async search(filters: EventSearchQuery): Promise<EventRecord[]> {
    const where: Prisma.EventWhereInput = {};

    if (filters.name) {
      where.name = { contains: filters.name, mode: 'insensitive' };
    }
    if (filters.venue) {
      where.venue = { contains: filters.venue, mode: 'insensitive' };
    }
    if (filters.category) {
      where.category = { equals: filters.category, mode: 'insensitive' };
    }
    if (filters.startDate || filters.endDate) {
      where.dateTime = {
        ...(filters.startDate ? { gte: filters.startDate } : {}),
        ...(filters.endDate ? { lte: filters.endDate } : {}),
      };
    }
    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
      where.ticketPrice = {
        ...(filters.minPrice !== undefined ? { gte: new Prisma.Decimal(filters.minPrice) } : {}),
        ...(filters.maxPrice !== undefined ? { lte: new Prisma.Decimal(filters.maxPrice) } : {}),
      };
    }

    return this.prisma.event.findMany({
      where,
      orderBy: { dateTime: 'asc' },
    });
  }

  async update(id: string, input: UpdateEventRecordInput): Promise<EventRecord> {
    try {
      return await this.prisma.event.update({
        where: { id },
        data: {
          ...(input.eventCode !== undefined ? { eventCode: input.eventCode } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.venue !== undefined ? { venue: input.venue } : {}),
          ...(input.category !== undefined ? { category: input.category } : {}),
          ...(input.dateTime !== undefined ? { dateTime: input.dateTime } : {}),
          ...(input.ticketPrice !== undefined
            ? { ticketPrice: new Prisma.Decimal(input.ticketPrice) }
            : {}),
          ...(input.seatsAvailable !== undefined ? { seatsAvailable: input.seatsAvailable } : {}),
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === 'P2002') {
          throw new ConflictError(
            'An event with this event code already exists',
            ErrorCodes.DUPLICATE_EVENT_CODE,
          );
        }
        if (err.code === 'P2025') {
          throw new NotFoundError('Event not found', ErrorCodes.EVENT_NOT_FOUND);
        }
      }
      throw err;
    }
  }

  async delete(id: string): Promise<boolean> {
    try {
      await this.prisma.event.delete({ where: { id } });
      return true;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        return false;
      }
      throw err;
    }
  }
}
