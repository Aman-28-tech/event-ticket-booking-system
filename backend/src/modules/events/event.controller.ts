/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    HTTP transport adapter for `/api/events/*`. Translates validated Express
 *    inputs into `EventService` commands and serializes outputs via `sendSuccess`.
 * 2. Why This Design Is Optimal:
 *    Zero Prisma imports or domain rules exist in this file, ensuring HTTP
 *    concerns remain decoupled from business invariants and repository queries.
 * 3. Invariants & Trade-offs:
 *    Assumes upstream `validate` and `authenticate`/`requireRole` middlewares have
 *    enforced input structure and access control prior to controller entry.
 */
import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/http/api-response';
import type {
  CreateEventDto,
  EventIdParamDto,
  SearchEventsQueryDto,
  UpdateEventDto,
} from './event.schema';
import type { EventService } from './event.service';

export class EventController {
  constructor(private readonly eventService: EventService) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payload = req.body as CreateEventDto;
      const created = await this.eventService.createEvent(payload);
      sendSuccess(res, created, 201);
    } catch (err) {
      next(err);
    }
  };

  listUpcoming = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const events = await this.eventService.listUpcomingEvents();
      sendSuccess(res, events, 200);
    } catch (err) {
      next(err);
    }
  };

  search = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filters = req.query as unknown as SearchEventsQueryDto;
      const events = await this.eventService.searchEvents(filters);
      sendSuccess(res, events, 200);
    } catch (err) {
      next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params as EventIdParamDto;
      const payload = req.body as UpdateEventDto;
      const updated = await this.eventService.updateEvent(id, payload);
      sendSuccess(res, updated, 200);
    } catch (err) {
      next(err);
    }
  };

  remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id } = req.params as EventIdParamDto;
      const result = await this.eventService.deleteEvent(id);
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };
}
