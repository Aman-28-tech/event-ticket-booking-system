/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    HTTP transport adapter for `/api/events/:id/book`, `/api/events/:id/add-seats`,
 *    `/api/bookings/me`, and `/api/bookings/:id/cancel`. Contains zero Prisma
 *    calls or transaction/locking logic.
 * 2. Why This Design Is Optimal:
 *    Extracts authenticated `req.user.id` and validated Zod DTOs cleanly,
 *    delegating orchestration to `BookingService` and serializing envelopes
 *    consistently via `sendSuccess`.
 * 3. Invariants & Trade-offs:
 *    Relies on upstream `authenticate` middleware to guarantee `req.user` is
 *    defined, throwing `UnauthorizedError` defensively if missing.
 */
import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../../shared/errors/app-error';
import { sendSuccess } from '../../shared/http/api-response';
import type {
  AddSeatsDto,
  BookingResourceIdParamDto,
  BookTicketsDto,
} from './booking.schema';
import type { BookingService } from './booking.service';

function requireUserId(req: Request): string {
  if (!req.user) {
    throw new UnauthorizedError();
  }
  return req.user.id;
}

export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  book = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = requireUserId(req);
      const { id: eventId } = req.params as BookingResourceIdParamDto;
      const { tickets } = req.body as BookTicketsDto;
      const booking = await this.bookingService.bookTickets({
        userId,
        eventId,
        tickets,
      });
      sendSuccess(res, booking, 201);
    } catch (err) {
      next(err);
    }
  };

  addSeats = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { id: eventId } = req.params as BookingResourceIdParamDto;
      const { seats } = req.body as AddSeatsDto;
      const updatedEvent = await this.bookingService.addSeats(eventId, seats);
      sendSuccess(res, updatedEvent, 200);
    } catch (err) {
      next(err);
    }
  };

  getMyBookings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = requireUserId(req);
      const bookings = await this.bookingService.getMyBookings(userId);
      sendSuccess(res, bookings, 200);
    } catch (err) {
      next(err);
    }
  };

  cancel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = requireUserId(req);
      const { id: bookingId } = req.params as BookingResourceIdParamDto;
      const cancelled = await this.bookingService.cancelBooking({
        bookingId,
        userId,
      });
      sendSuccess(res, cancelled, 200);
    } catch (err) {
      next(err);
    }
  };
}
