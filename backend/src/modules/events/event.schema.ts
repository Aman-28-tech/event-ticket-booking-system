/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Defines Zod validation schemas for event CRUD and multi-criteria search
 *    queries at the HTTP transport boundary. Contains zero DB or business logic.
 * 2. Why This Design Is Optimal:
 *    Validates UUID params, strict non-negative 2-decimal monetary values, whole
 *    seat counts, and ISO-8601 date strings (converting date-only `YYYY-MM-DD`
 *    search bounds to UTC day boundaries) before entering `EventController`.
 * 3. Invariants & Trade-offs:
 *    Rejects fractional seats, negative prices, or malformed timestamps with
 *    `400 VALIDATION_ERROR`; range ordering (`minPrice <= maxPrice`) is verified
 *    in `EventService` so unit tests without HTTP also enforce `INVALID_SEARCH_RANGE`.
 */
import { z } from 'zod';

const DECIMAL_PRICE_REGEX = /^\d+(\.\d{1,2})?$/;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const nonEmptyTrimmed = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

const decimalPriceInput = z
  .union([z.number(), z.string()])
  .transform((val) => (typeof val === 'number' ? val.toString() : val.trim()))
  .refine((val) => DECIMAL_PRICE_REGEX.test(val), {
    message: 'Price must be a non-negative number with at most 2 decimal places',
  })
  .refine((val) => Number.isFinite(Number(val)) && Number(val) >= 0, {
    message: 'Price must be zero or greater',
  });

const isoDateTimeInput = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'dateTime must be a valid ISO-8601 timestamp',
  })
  .transform((val) => new Date(val));

function parseSearchDate(raw: string, bound: 'start' | 'end'): Date | null {
  const trimmed = raw.trim();
  if (DATE_ONLY_REGEX.test(trimmed)) {
    const suffix = bound === 'start' ? 'T00:00:00.000Z' : 'T23:59:59.999Z';
    const parsed = new Date(`${trimmed}${suffix}`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const timestamp = Date.parse(trimmed);
  return Number.isNaN(timestamp) ? null : new Date(timestamp);
}

const optionalQueryString = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

export const eventIdParamSchema = z.object({
  id: z.string().uuid('Event ID must be a valid UUID'),
});

export const createEventSchema = z.object({
  eventCode: nonEmptyTrimmed(2, 40, 'Event code'),
  name: nonEmptyTrimmed(2, 150, 'Event name'),
  venue: nonEmptyTrimmed(2, 150, 'Venue'),
  category: nonEmptyTrimmed(2, 50, 'Category'),
  dateTime: isoDateTimeInput,
  ticketPrice: decimalPriceInput,
  seatsAvailable: z
    .number({ invalid_type_error: 'seatsAvailable must be a whole integer' })
    .int('seatsAvailable must be a whole integer')
    .min(0, 'seatsAvailable cannot be negative'),
});

export const updateEventSchema = createEventSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one event field must be provided for update',
  });

export const searchEventsQuerySchema = z.object({
  name: optionalQueryString,
  venue: optionalQueryString,
  category: optionalQueryString,
  startDate: optionalQueryString
    .refine((val) => val === undefined || parseSearchDate(val, 'start') !== null, {
      message: 'startDate must be a valid ISO date or timestamp',
    })
    .transform((val) => (val ? (parseSearchDate(val, 'start') ?? undefined) : undefined)),
  endDate: optionalQueryString
    .refine((val) => val === undefined || parseSearchDate(val, 'end') !== null, {
      message: 'endDate must be a valid ISO date or timestamp',
    })
    .transform((val) => (val ? (parseSearchDate(val, 'end') ?? undefined) : undefined)),
  minPrice: optionalQueryString
    .refine(
      (val) =>
        val === undefined ||
        (DECIMAL_PRICE_REGEX.test(val) && Number.isFinite(Number(val)) && Number(val) >= 0),
      {
        message: 'minPrice must be a non-negative number with at most 2 decimal places',
      },
    ),
  maxPrice: optionalQueryString
    .refine(
      (val) =>
        val === undefined ||
        (DECIMAL_PRICE_REGEX.test(val) && Number.isFinite(Number(val)) && Number(val) >= 0),
      {
        message: 'maxPrice must be a non-negative number with at most 2 decimal places',
      },
    ),
});

export type EventIdParamDto = z.infer<typeof eventIdParamSchema>;
export type CreateEventDto = z.infer<typeof createEventSchema>;
export type UpdateEventDto = z.infer<typeof updateEventSchema>;
export type SearchEventsQueryDto = z.infer<typeof searchEventsQuerySchema>;
