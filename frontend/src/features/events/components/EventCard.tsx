/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Renders an individual event summary card with category badge, code, venue,
 *    localized schedule, formatted price, seat stock badge, and Book CTA.
 * 2. Why This Design Is Optimal:
 *    Disables the booking trigger automatically whenever `seatsAvailable === 0`
 *    or `isEventStarted(event.dateTime)` is true, giving clear visual feedback
 *    before users open the booking modal.
 * 3. Invariants & Trade-offs:
 *    Accepts an optional `now` prop for deterministic temporal rendering tests.
 */
import { CalendarDays, MapPin, Ticket, Users } from 'lucide-react';
import { Badge, type BadgeVariant } from '../../../shared/components/Badge';
import { Button } from '../../../shared/components/Button';
import type { EventItem } from '../../../shared/types/api.types';
import {
  formatCategoryLabel,
  formatCurrency,
  formatEventDateTime,
  isEventStarted,
} from '../../../shared/utils/formatters';

const CATEGORY_VARIANTS: Record<string, BadgeVariant> = {
  concert: 'indigo',
  conference: 'slate',
  sports: 'emerald',
  theatre: 'amber',
};

export interface EventCardProps {
  readonly event: EventItem;
  readonly onBook: (event: EventItem) => void;
  readonly referenceNow?: Date;
}

export function EventCard({ event, onBook, referenceNow }: EventCardProps) {
  const started = isEventStarted(event.dateTime, referenceNow);
  const soldOut = event.seatsAvailable === 0;
  const bookDisabled = started || soldOut;

  const availabilityBadge = started ? (
    <Badge variant="slate">Event Started</Badge>
  ) : soldOut ? (
    <Badge variant="rose">Sold Out</Badge>
  ) : event.seatsAvailable <= 10 ? (
    <Badge variant="amber">Only {event.seatsAvailable} left</Badge>
  ) : (
    <Badge variant="emerald">{event.seatsAvailable} seats left</Badge>
  );

  const buttonLabel = started ? 'Event Started' : soldOut ? 'Sold Out' : 'Book Tickets';
  const buttonAriaLabel = started
    ? `Book tickets for ${event.name} (unavailable: Event Started)`
    : soldOut
      ? `Book tickets for ${event.name} (unavailable: Sold Out)`
      : `Book tickets for ${event.name}`;

  return (
    <article className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant={CATEGORY_VARIANTS[event.category.toLowerCase()] ?? 'indigo'}>
            {formatCategoryLabel(event.category)}
          </Badge>
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs font-medium text-slate-600">
            {event.eventCode}
          </span>
        </div>

        <h3 className="mt-4 text-lg font-bold tracking-tight text-slate-900 group-hover:text-brand-700">
          {event.name}
        </h3>

        <dl className="mt-4 space-y-2.5 text-sm text-slate-600">
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <dd>{event.venue}</dd>
          </div>
          <div className="flex items-start gap-2.5">
            <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <dd>{formatEventDateTime(event.dateTime)}</dd>
          </div>
          <div className="flex items-center gap-2.5">
            <Users className="h-4 w-4 shrink-0 text-slate-400" />
            <dd>{availabilityBadge}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">Ticket Price</p>
          <p className="text-xl font-extrabold text-slate-900">
            {formatCurrency(event.ticketPrice)}
          </p>
        </div>

        <Button
          variant="primary"
          disabled={bookDisabled}
          aria-label={buttonAriaLabel}
          onClick={() => onBook(event)}
        >
          <Ticket className="h-4 w-4" />
          {buttonLabel}
        </Button>
      </div>
    </article>
  );
}
