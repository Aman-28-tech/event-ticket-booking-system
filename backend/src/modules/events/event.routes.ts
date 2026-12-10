/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Declares protected `/api/events/*` Express routes, binding JWT auth,
 *    ADMIN RBAC guards, and Zod validation before delegating to `EventController`.
 * 2. Why This Design Is Optimal:
 *    Applying `router.use(authenticate)` at router root guarantees zero accidental
 *    unauthenticated event routes, while mounting `/search` ahead of `/:id`
 *    prevents Express path shadowing.
 * 3. Invariants & Trade-offs:
 *    All write operations (`POST`, `PUT`, `DELETE`) require `ADMIN` role via
 *    `requireRole('ADMIN')`; read/search routes allow any authenticated user.
 */
import type { PrismaClient } from '@prisma/client';
import { Router } from 'express';
import { authenticate } from '../../shared/middleware/auth.middleware';
import { requireRole } from '../../shared/middleware/rbac.middleware';
import { validate } from '../../shared/middleware/validate.middleware';
import { EventController } from './event.controller';
import { PrismaEventRepository } from './event.repository';
import {
  createEventSchema,
  eventIdParamSchema,
  searchEventsQuerySchema,
  updateEventSchema,
} from './event.schema';
import { EventService } from './event.service';

export function createEventRouter(prisma: PrismaClient): Router {
  const repository = new PrismaEventRepository(prisma);
  const service = new EventService(repository);
  const controller = new EventController(service);

  const router = Router();
  router.use(authenticate);

  router.get('/', controller.listUpcoming);
  router.get('/search', validate({ query: searchEventsQuerySchema }), controller.search);
  router.post(
    '/',
    requireRole('ADMIN'),
    validate({ body: createEventSchema }),
    controller.create,
  );
  router.put(
    '/:id',
    requireRole('ADMIN'),
    validate({ params: eventIdParamSchema, body: updateEventSchema }),
    controller.update,
  );
  router.delete(
    '/:id',
    requireRole('ADMIN'),
    validate({ params: eventIdParamSchema }),
    controller.remove,
  );

  return router;
}
