/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Defines Zod input schemas for booking tickets, adding seats, and UUID
 *    route parameter validation at the HTTP transport boundary.
 * 2. Why This Design Is Optimal:
 *    Rejecting zero, negative, non-numeric, or fractional values (`1.5`) via
 *    `z.number().int().min(1)` prevents invalid payloads from entering ACID
 *    database transactions or holding row locks unnecessarily.
 * 3. Invariants & Trade-offs:
 *    Enforces strict JSON number types (never silently coercing strings like
 *    `"2"` into numbers) to preserve predictable API contract behavior.
 */
import { z } from 'zod';

export const bookingResourceIdParamSchema = z.object({
  id: z.string().uuid('Resource ID must be a valid UUID'),
});

export const bookTicketsSchema = z.object({
  tickets: z
    .number({
      required_error: 'tickets is required',
      invalid_type_error: 'tickets must be a whole integer',
    })
    .int('tickets must be a whole integer')
    .min(1, 'tickets must be at least 1')
    .max(10_000, 'tickets exceeds maximum single-booking limit'),
});

export const addSeatsSchema = z.object({
  seats: z
    .number({
      required_error: 'seats is required',
      invalid_type_error: 'seats must be a whole integer',
    })
    .int('seats must be a whole integer')
    .min(1, 'seats must be at least 1')
    .max(1_000_000, 'seats exceeds maximum batch size'),
});

export type BookingResourceIdParamDto = z.infer<typeof bookingResourceIdParamSchema>;
export type BookTicketsDto = z.infer<typeof bookTicketsSchema>;
export type AddSeatsDto = z.infer<typeof addSeatsSchema>;
