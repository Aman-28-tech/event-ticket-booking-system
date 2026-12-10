/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Displays an individual user booking record with snapshotted unit/total
 *    prices, booking timestamp, status badge, and conditional Cancel button.
 * 2. Why This Design Is Optimal:
 *    Enforces `canCancel = status === 'CONFIRMED' && !isEventStarted(event.dateTime)`
 *    so users only see an active cancellation control on eligible upcoming
 *    bookings, mirroring backend invariants cleanly.
 * 3. Invariants & Trade-offs:
 *    Displays snapshotted `unitPrice` and `totalPrice` from the booking record
 *    regardless of subsequent event price edits by admins.
 */
import { Ban, CalendarDays, MapPin, Ticket } from 'lucide-react';
import { Badge } from '../../../shared/components/Badge';
import { Button } from '../../../shared/components/Button';
import type { BookingItem } from '../../../shared/types/api.types';
import {
  formatCategoryLabel,
  formatCurrency,
  formatEventDateTime,
  isEventStarted,
} from '../../../shared/utils/formatters';

export interface BookingCardProps {
  readonly booking: BookingItem;
  readonly onRequestCancel: (booking: BookingItem) => void;
  readonly referenceNow?: Date;
}

export function BookingCard({ booking, onRequestCancel, referenceNow }: BookingCardProps) {
  const started = isEventStarted(booking.event.dateTime, referenceNow);
  const isConfirmed = booking.status === 'CONFIRMED';
  const canCancel = isConfirmed && !started;

  return (
    <article className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isConfirmed ? 'emerald' : 'slate'}>
            {isConfirmed ? 'Confirmed' : 'Cancelled'}
          </Badge>
          <Badge variant="indigo">{formatCategoryLabel(booking.event.category)}</Badge>
          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
            {booking.event.eventCode}
          </span>
        </div>

        <div>
          <h3 className="text-lg font-bold text-slate-900">{booking.event.name}</h3>
          <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-slate-400" />
              {booking.event.venue}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="h-4 w-4 text-slate-400" />
              {formatEventDateTime(booking.event.dateTime)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1 font-medium text-slate-700">
            <Ticket className="h-3.5 w-3.5 text-brand-600" />
            {booking.tickets} ticket{booking.tickets > 1 ? 's' : ''} ×{' '}
            {formatCurrency(booking.unitPrice)}
          </span>
          <span>Booked on {formatEventDateTime(booking.bookedAt)}</span>
          {booking.cancelledAt && (
            <span className="text-rose-600">
              Cancelled on {formatEventDateTime(booking.cancelledAt)}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-row items-center justify-between gap-4 border-t border-slate-100 pt-4 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
        <div className="sm:text-right">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Total Paid
          </p>
          <p className="text-2xl font-extrabold text-slate-900">
            {formatCurrency(booking.totalPrice)}
          </p>
        </div>

        {canCancel ? (
          <Button
            variant="danger"
            size="sm"
            onClick={() => onRequestCancel(booking)}
          >
            <Ban className="h-4 w-4" />
            Cancel Booking
          </Button>
        ) : (
          <span className="text-xs font-medium text-slate-400">
            {!isConfirmed ? 'Already cancelled' : 'Event already started'}
          </span>
        )}
      </div>
    </article>
  );
}
