/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Displays the authenticated user's booking history, handles cancellation
 *    confirmation modals, and refreshes ticket lists after cancellation.
 * 2. Why This Design Is Optimal:
 *    Requiring an explicit confirmation modal before invoking `POST /cancel`
 *    prevents accidental seat release while surfacing API conflict messages cleanly.
 * 3. Invariants & Trade-offs:
 *    Relies exclusively on `/api/bookings/me`, which enforces user isolation on
 *    the server side.
 */
import { AlertTriangle, Ticket } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../../app/providers';
import { ApiClientError } from '../../../shared/api/http-client';
import { Button } from '../../../shared/components/Button';
import { Modal } from '../../../shared/components/Modal';
import type { BookingItem } from '../../../shared/types/api.types';
import { formatCurrency } from '../../../shared/utils/formatters';
import { cancelBooking, getMyBookings } from '../api/bookings.api';
import { BookingCard } from '../components/BookingCard';

export function MyBookingsPage() {
  const { showToast } = useToast();
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingCancel, setPendingCancel] = useState<BookingItem | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getMyBookings();
      setBookings(data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to load your bookings right now.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  const handleConfirmCancel = async () => {
    if (!pendingCancel) {
      return;
    }
    setCancelling(true);
    try {
      const updated = await cancelBooking(pendingCancel.id);
      setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      setPendingCancel(null);
      showToast(
        `Cancelled ${updated.tickets} ticket${updated.tickets > 1 ? 's' : ''} for ${updated.event.name}.`,
        'success',
      );
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to cancel this booking.';
      showToast(msg, 'error');
      setPendingCancel(null);
      void loadBookings();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">My Bookings</h1>
          <p className="mt-1 text-sm text-slate-600">
            Review your confirmed reservations or cancel upcoming bookings before showtime.
          </p>
        </div>
        {!loading && !error && (
          <p className="text-sm font-semibold text-slate-500">
            {bookings.length} reservation{bookings.length === 1 ? '' : 's'}
          </p>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 p-6 sm:flex-row"
        >
          <p className="text-sm font-medium text-rose-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadBookings()}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div aria-label="Loading bookings" className="space-y-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
            />
          ))}
        </div>
      ) : bookings.length === 0 && !error ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <Ticket className="h-12 w-12 text-slate-300" />
          <h2 className="mt-4 text-lg font-bold text-slate-900">No bookings yet</h2>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Browse upcoming events and reserve your seats in seconds.
          </p>
          <Link to="/events" className="mt-5">
            <Button variant="primary">Explore Events</Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((booking) => (
            <BookingCard
              key={booking.id}
              booking={booking}
              onRequestCancel={(chosen) => setPendingCancel(chosen)}
            />
          ))}
        </div>
      )}

      <Modal
        isOpen={Boolean(pendingCancel)}
        onClose={() => setPendingCancel(null)}
        title="Confirm Cancellation"
        subtitle={pendingCancel ? pendingCancel.event.name : undefined}
      >
        {pendingCancel && (
          <div className="space-y-5">
            <div className="flex items-start gap-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <p>
                Cancelling will release{' '}
                <strong>
                  {pendingCancel.tickets} seat{pendingCancel.tickets > 1 ? 's' : ''}
                </strong>{' '}
                back to public inventory (total{' '}
                <strong>{formatCurrency(pendingCancel.totalPrice)}</strong>). This action
                cannot be undone.
              </p>
            </div>
            <div className="flex justify-end gap-3">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setPendingCancel(null)}
              >
                Keep Booking
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={cancelling}
                onClick={() => void handleConfirmCancel()}
              >
                Confirm Cancellation
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </main>
  );
}
