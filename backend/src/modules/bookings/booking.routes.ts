/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Declares protected booking and seat-inventory routes (`/events/:id/book`,
 *    `/events/:id/add-seats`, `/bookings/me`, `/bookings/:id/cancel`) with JWT,
 *    RBAC, and Zod boundary middlewares.
 * 2. Why This Design Is Optimal:
 *    Consolidates booking-domain paths in one router wired cleanly to
 *    `PrismaBookingRepository -> BookingService -> BookingController`.
 * 3. Invariants & Trade-offs:
 *    All routes require JWT `authenticate`; `/events/:id/add-seats` strictly
 *    requires `ADMIN` role, while `/bookings/:id/cancel` allows any authenticated
 *    caller so `BookingService` enforces strict owner-only `403` isolation.
 */
import type { PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../shared/middleware/auth.middleware';
import { requireRole } from '../../shared/middleware/rbac.middleware';
import { validate } from '../../shared/middleware/validate.middleware';
import { BookingController } from './booking.controller';
import { PrismaBookingRepository } from './booking.repository';
import {
  addSeatsSchema,
  bookingResourceIdParamSchema,
  bookTicketsSchema,
} from './booking.schema';
import { BookingService } from './booking.service';

export function createBookingRouter(prisma: PrismaClient): Router {
  const repository = new PrismaBookingRepository(prisma);
  const service = new BookingService(repository);
  const controller = new BookingController(service);

  const router = Router();
  router.use(authenticate);

  router.post(
    '/events/:id/book',
    validate({ params: bookingResourceIdParamSchema, body: bookTicketsSchema }),
    controller.book,
  );
  router.post(
    '/events/:id/add-seats',
    requireRole('ADMIN'),
    validate({ params: bookingResourceIdParamSchema, body: addSeatsSchema }),
    controller.addSeats,
  );
  router.get('/bookings/me', controller.getMyBookings);
  router.post(
    '/bookings/:id/cancel',
    validate({ params: bookingResourceIdParamSchema }),
    controller.cancel,
  );

  return router;
}
