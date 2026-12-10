/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Interactive booking dialog enabling whole-number ticket selection, live
 *    penny-exact total preview, client validation, and submission to `/book`.
 * 2. Why This Design Is Optimal:
 *    Validates whole-number bounds (`1..seatsAvailable`) locally before
 *    network calls while also surfacing backend concurrency rejections (`409
 *    INSUFFICIENT_SEATS`) cleanly inside the dialog so users can adjust quantity.
 * 3. Invariants & Trade-offs:
 *    Resets ticket count to `1` whenever a new event opens; relies on
 *    `computeTotalPreview` cent arithmetic to match backend `Decimal` math.
 */
import { Minus, Plus, Ticket } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../../shared/api/http-client';
import { Button } from '../../../shared/components/Button';
import { Modal } from '../../../shared/components/Modal';
import type { BookingItem, EventItem } from '../../../shared/types/api.types';
import {
  computeTotalPreview,
  formatCurrency,
  formatEventDateTime,
} from '../../../shared/utils/formatters';
import { bookTickets } from '../../bookings/api/bookings.api';

export interface BookTicketsModalProps {
  readonly event: EventItem | null;
  readonly onClose: () => void;
  readonly onBooked: (booking: BookingItem) => void;
}

export function BookTicketsModal({ event, onClose, onBooked }: BookTicketsModalProps) {
  const [ticketInput, setTicketInput] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setTicketInput('1');
    setError(null);
  }, [event?.id]);

  if (!event) {
    return null;
  }

  const parsedNumber = Number(ticketInput);
  const isWholePositive =
    ticketInput.trim() !== '' && Number.isInteger(parsedNumber) && parsedNumber >= 1;
  const effectiveQty = isWholePositive ? parsedNumber : 0;

  const stepQuantity = (delta: number) => {
    const base = isWholePositive ? parsedNumber : 1;
    const next = Math.min(Math.max(1, base + delta), event.seatsAvailable);
    setTicketInput(String(next));
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isWholePositive) {
      setError('Please enter a whole number of at least 1 ticket.');
      return;
    }
    if (parsedNumber > event.seatsAvailable) {
      setError(`Only ${event.seatsAvailable} seats are currently available.`);
      return;
    }

    setSubmitting(true);
    try {
      const booking = await bookTickets(event.id, parsedNumber);
      onBooked(booking);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to complete booking. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(event)}
      onClose={onClose}
      title="Book Tickets"
      subtitle={`${event.name} · ${event.eventCode}`}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600 ring-1 ring-slate-200/70">
          <p className="font-semibold text-slate-900">{event.venue}</p>
          <p className="mt-0.5">{formatEventDateTime(event.dateTime)}</p>
          <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 text-xs font-medium">
            <span>Price per ticket: {formatCurrency(event.ticketPrice)}</span>
            <span className="text-emerald-700">{event.seatsAvailable} seats remaining</span>
          </div>
        </div>

        <div>
          <label htmlFor="ticket-quantity" className="mb-1.5 block text-sm font-medium text-slate-700">
            Number of tickets
          </label>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              aria-label="Decrease tickets"
              disabled={!isWholePositive || parsedNumber <= 1}
              onClick={() => stepQuantity(-1)}
            >
              <Minus className="h-4 w-4" />
            </Button>
            <input
              id="ticket-quantity"
              type="number"
              min={1}
              max={event.seatsAvailable}
              step={1}
              value={ticketInput}
              onChange={(e) => {
                setTicketInput(e.target.value);
                setError(null);
              }}
              className="block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-center text-base font-bold text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            />
            <Button
              type="button"
              variant="secondary"
              size="md"
              aria-label="Increase tickets"
              disabled={isWholePositive && parsedNumber >= event.seatsAvailable}
              onClick={() => stepQuantity(1)}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3 text-brand-950">
          <span className="text-sm font-semibold">Total Price</span>
          <span className="text-xl font-extrabold">
            {computeTotalPreview(event.ticketPrice, effectiveQty)}
          </span>
        </div>

        <div className="flex justify-end gap-3 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            <Ticket className="h-4 w-4" />
            Confirm Booking
          </Button>
        </div>
      </form>
    </Modal>
  );
}
