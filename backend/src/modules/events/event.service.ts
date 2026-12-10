/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Enforces domain invariants for event management and discovery (code
 *    normalization, unique eventCode checks across create and update, upcoming
 *    event sorting, and search range validation). Never imports Express or PrismaClient.
 * 2. Why This Design Is Optimal:
 *    Dependence on `IEventRepository` allows sub-millisecond unit testing with
 *    in-memory doubles while guaranteeing exact `Prisma.Decimal` formatting and
 *    conflict detection before persistence writes occur.
 * 3. Invariants & Trade-offs:
 *    Normalizes `eventCode` uppercase and `category` lowercase; serializes
 *    `ticketPrice` strictly as a 2-decimal string (`"49.99"`) to avoid IEEE-754 drift.
 */
import { Prisma } from '@prisma/client';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error';
import { ErrorCodes } from '../../shared/errors/error-codes';

export interface EventRecord {
  readonly id: string;
  readonly eventCode: string;
  readonly name: string;
  readonly venue: string;
  readonly category: string;
  readonly dateTime: Date;
  readonly ticketPrice: Prisma.Decimal;
  readonly seatsAvailable: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateEventRecordInput {
  readonly eventCode: string;
  readonly name: string;
  readonly venue: string;
  readonly category: string;
  readonly dateTime: Date;
  readonly ticketPrice: string;
  readonly seatsAvailable: number;
}

export interface UpdateEventRecordInput {
  readonly eventCode?: string;
  readonly name?: string;
  readonly venue?: string;
  readonly category?: string;
  readonly dateTime?: Date;
  readonly ticketPrice?: string;
  readonly seatsAvailable?: number;
}

export interface EventSearchQuery {
  readonly name?: string;
  readonly venue?: string;
  readonly category?: string;
  readonly startDate?: Date;
  readonly endDate?: Date;
  readonly minPrice?: string;
  readonly maxPrice?: string;
}

export interface IEventRepository {
  create(input: CreateEventRecordInput): Promise<EventRecord>;
  findById(id: string): Promise<EventRecord | null>;
  findByEventCode(eventCode: string): Promise<EventRecord | null>;
  listUpcoming(now: Date): Promise<EventRecord[]>;
  search(filters: EventSearchQuery): Promise<EventRecord[]>;
  update(id: string, input: UpdateEventRecordInput): Promise<EventRecord>;
  delete(id: string): Promise<boolean>;
}

export interface EventDTO {
  readonly id: string;
  readonly eventCode: string;
  readonly name: string;
  readonly venue: string;
  readonly category: string;
  readonly dateTime: string;
  readonly ticketPrice: string;
  readonly seatsAvailable: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export function toEventDTO(record: EventRecord): EventDTO {
  return {
    id: record.id,
    eventCode: record.eventCode,
    name: record.name,
    venue: record.venue,
    category: record.category,
    dateTime: record.dateTime.toISOString(),
    ticketPrice: record.ticketPrice.toFixed(2),
    seatsAvailable: record.seatsAvailable,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export class EventService {
  constructor(private readonly eventRepository: IEventRepository) {}

  async createEvent(input: CreateEventRecordInput): Promise<EventDTO> {
    const normalizedCode = input.eventCode.trim().toUpperCase();
    const existing = await this.eventRepository.findByEventCode(normalizedCode);
    if (existing) {
      throw new ConflictError(
        `An event with code "${normalizedCode}" already exists`,
        ErrorCodes.DUPLICATE_EVENT_CODE,
      );
    }

    const created = await this.eventRepository.create({
      eventCode: normalizedCode,
      name: input.name.trim(),
      venue: input.venue.trim(),
      category: input.category.trim().toLowerCase(),
      dateTime: input.dateTime,
      ticketPrice: new Prisma.Decimal(input.ticketPrice).toFixed(2),
      seatsAvailable: input.seatsAvailable,
    });

    return toEventDTO(created);
  }

  async listUpcomingEvents(now: Date = new Date()): Promise<EventDTO[]> {
    const events = await this.eventRepository.listUpcoming(now);
    return events.map(toEventDTO);
  }

  async searchEvents(filters: EventSearchQuery): Promise<EventDTO[]> {
    if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
      throw new BadRequestError(
        'startDate cannot be after endDate',
        ErrorCodes.INVALID_SEARCH_RANGE,
      );
    }

    if (filters.minPrice !== undefined && filters.maxPrice !== undefined) {
      const min = new Prisma.Decimal(filters.minPrice);
      const max = new Prisma.Decimal(filters.maxPrice);
      if (min.gt(max)) {
        throw new BadRequestError(
          'minPrice cannot be greater than maxPrice',
          ErrorCodes.INVALID_SEARCH_RANGE,
        );
      }
    }

    const results = await this.eventRepository.search({
      ...(filters.name ? { name: filters.name.trim() } : {}),
      ...(filters.venue ? { venue: filters.venue.trim() } : {}),
      ...(filters.category ? { category: filters.category.trim().toLowerCase() } : {}),
      ...(filters.startDate ? { startDate: filters.startDate } : {}),
      ...(filters.endDate ? { endDate: filters.endDate } : {}),
      ...(filters.minPrice !== undefined
        ? { minPrice: new Prisma.Decimal(filters.minPrice).toFixed(2) }
        : {}),
      ...(filters.maxPrice !== undefined
        ? { maxPrice: new Prisma.Decimal(filters.maxPrice).toFixed(2) }
        : {}),
    });

    return results.map(toEventDTO);
  }

  async updateEvent(id: string, input: UpdateEventRecordInput): Promise<EventDTO> {
    const existing = await this.eventRepository.findById(id);
    if (!existing) {
      throw new NotFoundError('Event not found', ErrorCodes.EVENT_NOT_FOUND);
    }

    let normalizedCode: string | undefined;
    if (input.eventCode !== undefined) {
      normalizedCode = input.eventCode.trim().toUpperCase();
      if (normalizedCode !== existing.eventCode) {
        const collision = await this.eventRepository.findByEventCode(normalizedCode);
        if (collision && collision.id !== id) {
          throw new ConflictError(
            `An event with code "${normalizedCode}" already exists`,
            ErrorCodes.DUPLICATE_EVENT_CODE,
          );
        }
      }
    }

    const updated = await this.eventRepository.update(id, {
      ...(normalizedCode !== undefined ? { eventCode: normalizedCode } : {}),
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.venue !== undefined ? { venue: input.venue.trim() } : {}),
      ...(input.category !== undefined ? { category: input.category.trim().toLowerCase() } : {}),
      ...(input.dateTime !== undefined ? { dateTime: input.dateTime } : {}),
      ...(input.ticketPrice !== undefined
        ? { ticketPrice: new Prisma.Decimal(input.ticketPrice).toFixed(2) }
        : {}),
      ...(input.seatsAvailable !== undefined ? { seatsAvailable: input.seatsAvailable } : {}),
    });

    return toEventDTO(updated);
  }

  async deleteEvent(id: string): Promise<{ deleted: true; id: string }> {
    const deleted = await this.eventRepository.delete(id);
    if (!deleted) {
      throw new NotFoundError('Event not found', ErrorCodes.EVENT_NOT_FOUND);
    }
    return { deleted: true, id };
  }
}
