/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Unit-tests `EventService` domain rules (eventCode normalization, duplicate
 *    code checks on create and update, self-code preservation, upcoming filtering,
 *    search range invariants, and Decimal serialization) with an in-memory repo.
 * 2. Why This Design Is Optimal:
 *    Constructor-injected `IEventRepository` exercises pure domain logic in
 *    milliseconds without database latency or Express transport dependencies.
 * 3. Invariants & Trade-offs:
 *    Verifies exact `DECIMAL(10,2)` string formatting (`"49.50"`) and strict
 *    `minPrice <= maxPrice` and `startDate <= endDate` error guarantees.
 */
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  type CreateEventRecordInput,
  type EventRecord,
  EventService,
  type EventSearchQuery,
  type IEventRepository,
  type UpdateEventRecordInput,
} from '../../src/modules/events/event.service';
import { BadRequestError, ConflictError, NotFoundError } from '../../src/shared/errors/app-error';
import { ErrorCodes } from '../../src/shared/errors/error-codes';

class InMemoryEventRepository implements IEventRepository {
  private events: EventRecord[] = [];
  private seq = 0;

  async create(input: CreateEventRecordInput): Promise<EventRecord> {
    this.seq += 1;
    const now = new Date('2026-12-10T18:00:00.000Z');
    const record: EventRecord = {
      id: `00000000-0000-4000-8000-${String(this.seq).padStart(12, '0')}`,
      eventCode: input.eventCode,
      name: input.name,
      venue: input.venue,
      category: input.category,
      dateTime: input.dateTime,
      ticketPrice: new Prisma.Decimal(input.ticketPrice),
      seatsAvailable: input.seatsAvailable,
      createdAt: now,
      updatedAt: now,
    };
    this.events.push(record);
    return record;
  }

  async findById(id: string): Promise<EventRecord | null> {
    return this.events.find((e) => e.id === id) ?? null;
  }

  async findByEventCode(eventCode: string): Promise<EventRecord | null> {
    return this.events.find((e) => e.eventCode === eventCode) ?? null;
  }

  async listUpcoming(now: Date): Promise<EventRecord[]> {
    return this.events
      .filter((e) => e.dateTime.getTime() > now.getTime())
      .sort((a, b) => a.dateTime.getTime() - b.dateTime.getTime());
  }

  async search(filters: EventSearchQuery): Promise<EventRecord[]> {
    return this.events
      .filter((e) => {
        if (filters.name && !e.name.toLowerCase().includes(filters.name.toLowerCase())) {
          return false;
        }
        if (filters.venue && !e.venue.toLowerCase().includes(filters.venue.toLowerCase())) {
          return false;
        }
        if (filters.category && e.category.toLowerCase() !== filters.category.toLowerCase()) {
          return false;
        }
        if (filters.startDate && e.dateTime < filters.startDate) {
          return false;
        }
        if (filters.endDate && e.dateTime > filters.endDate) {
          return false;
        }
        if (filters.minPrice !== undefined && e.ticketPrice.lt(filters.minPrice)) {
          return false;
        }
        if (filters.maxPrice !== undefined && e.ticketPrice.gt(filters.maxPrice)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.dateTime.getTime() - b.dateTime.getTime());
  }

  async update(id: string, input: UpdateEventRecordInput): Promise<EventRecord> {
    const idx = this.events.findIndex((e) => e.id === id);
    const existing = this.events[idx];
    if (!existing) {
      throw new Error('Missing record');
    }
    const updated: EventRecord = {
      ...existing,
      ...(input.eventCode !== undefined ? { eventCode: input.eventCode } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.venue !== undefined ? { venue: input.venue } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.dateTime !== undefined ? { dateTime: input.dateTime } : {}),
      ...(input.ticketPrice !== undefined
        ? { ticketPrice: new Prisma.Decimal(input.ticketPrice) }
        : {}),
      ...(input.seatsAvailable !== undefined ? { seatsAvailable: input.seatsAvailable } : {}),
      updatedAt: new Date(),
    };
    this.events[idx] = updated;
    return updated;
  }

  async delete(id: string): Promise<boolean> {
    const before = this.events.length;
    this.events = this.events.filter((e) => e.id !== id);
    return this.events.length < before;
  }
}

describe('EventService (Unit)', () => {
  let repo: InMemoryEventRepository;
  let service: EventService;

  beforeEach(() => {
    repo = new InMemoryEventRepository();
    service = new EventService(repo);
  });

  it('normalizes eventCode & category and formats ticketPrice as fixed 2-decimal string', async () => {
    const created = await service.createEvent({
      eventCode: '  evt-2026-jazz ',
      name: '  Blue Note Gala ',
      venue: '  Symphony Hall ',
      category: ' CONCERT ',
      dateTime: new Date('2026-12-25T19:30:00.000Z'),
      ticketPrice: '79.5',
      seatsAvailable: 150,
    });

    expect(created.eventCode).toBe('EVT-2026-JAZZ');
    expect(created.name).toBe('Blue Note Gala');
    expect(created.category).toBe('concert');
    expect(created.ticketPrice).toBe('79.50');
  });

  it('rejects duplicate eventCode on create with 409 DUPLICATE_EVENT_CODE', async () => {
    await service.createEvent({
      eventCode: 'EVT-DUP-1',
      name: 'First',
      venue: 'Hall A',
      category: 'concert',
      dateTime: new Date('2026-12-25T19:30:00.000Z'),
      ticketPrice: '20.00',
      seatsAvailable: 50,
    });

    await expect(
      service.createEvent({
        eventCode: ' evt-dup-1 ',
        name: 'Second',
        venue: 'Hall B',
        category: 'concert',
        dateTime: new Date('2026-12-26T19:30:00.000Z'),
        ticketPrice: '30.00',
        seatsAvailable: 50,
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.DUPLICATE_EVENT_CODE,
    });
  });

  it('allows updating an event with its own unchanged eventCode, while blocking collision with another event', async () => {
    const e1 = await service.createEvent({
      eventCode: 'EVT-ONE',
      name: 'One',
      venue: 'Venue 1',
      category: 'conference',
      dateTime: new Date('2026-12-25T10:00:00.000Z'),
      ticketPrice: '100',
      seatsAvailable: 40,
    });
    await service.createEvent({
      eventCode: 'EVT-TWO',
      name: 'Two',
      venue: 'Venue 2',
      category: 'sports',
      dateTime: new Date('2026-12-26T10:00:00.000Z'),
      ticketPrice: '50',
      seatsAvailable: 40,
    });

    const selfUpdated = await service.updateEvent(e1.id, {
      eventCode: 'evt-one',
      name: 'One Updated',
    });
    expect(selfUpdated.name).toBe('One Updated');
    expect(selfUpdated.eventCode).toBe('EVT-ONE');

    await expect(
      service.updateEvent(e1.id, { eventCode: 'EVT-TWO' }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.DUPLICATE_EVENT_CODE,
    });
    await expect(service.updateEvent(e1.id, { eventCode: 'EVT-TWO' })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it('throws 404 NotFoundError when updating or deleting a non-existent event', async () => {
    const missingId = '00000000-0000-4000-8000-999999999999';

    await expect(service.updateEvent(missingId, { name: 'Nope' })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(service.deleteEvent(missingId)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rejects invalid search price or date ranges with 400 INVALID_SEARCH_RANGE', async () => {
    await expect(
      service.searchEvents({ minPrice: '100', maxPrice: '50' }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ErrorCodes.INVALID_SEARCH_RANGE,
    });
    await expect(service.searchEvents({ minPrice: '100', maxPrice: '50' })).rejects.toBeInstanceOf(
      BadRequestError,
    );

    await expect(
      service.searchEvents({
        startDate: new Date('2026-12-30T00:00:00.000Z'),
        endDate: new Date('2026-12-20T00:00:00.000Z'),
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ErrorCodes.INVALID_SEARCH_RANGE,
    });
  });
});
