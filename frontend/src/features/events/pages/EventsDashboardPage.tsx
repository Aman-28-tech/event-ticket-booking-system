/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Displays all upcoming events, orchestrates multi-criteria search filters,
 *    renders loading skeletons/empty states, and coordinates the booking modal.
 * 2. Why This Design Is Optimal:
 *    Toggles seamlessly between `listUpcomingEvents()` (default chronological
 *    feed) and `searchEvents(filters)` when filters are applied, refreshing
 *    live seat counts right after a successful booking.
 * 3. Invariants & Trade-offs:
 *    Only displays active search results when filters are non-empty; clears back
 *    to upcoming events on Reset.
 */
import { CalendarX2, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../../app/providers';
import { ApiClientError } from '../../../shared/api/http-client';
import { Button } from '../../../shared/components/Button';
import type { BookingItem, EventItem, EventSearchFilters } from '../../../shared/types/api.types';
import { listUpcomingEvents, searchEvents } from '../api/events.api';
import { BookTicketsModal } from '../components/BookTicketsModal';
import { EventCard } from '../components/EventCard';
import { EventFilters } from '../components/EventFilters';

export function EventsDashboardPage() {
  const { showToast } = useToast();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [activeFilters, setActiveFilters] = useState<EventSearchFilters | null>(null);
  const [filterResetSignal, setFilterResetSignal] = useState(0);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(async (filters: EventSearchFilters | null) => {
    setLoading(true);
    setError(null);
    try {
      const hasAnyFilter =
        filters !== null && Object.values(filters).some((value) => Boolean(value));
      const data = hasAnyFilter
        ? await searchEvents(filters)
        : await listUpcomingEvents();
      setEvents(data);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to load events right now.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents(activeFilters);
  }, [activeFilters, loadEvents]);

  const handleBooked = (booking: BookingItem) => {
    setSelectedEvent(null);
    showToast(
      `Booked ${booking.tickets} ticket${booking.tickets > 1 ? 's' : ''} for ${booking.event.name}!`,
      'success',
    );
    void loadEvents(activeFilters);
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            <Sparkles className="h-3.5 w-3.5" />
            Live Ticket Inventory
          </div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
            {activeFilters ? 'Filtered Events' : 'Upcoming Events'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse curated concerts, tech summits, sports fixtures, and theatre shows.
          </p>
        </div>
        {!loading && !error && (
          <p className="text-sm font-semibold text-slate-500">
            Showing {events.length} event{events.length === 1 ? '' : 's'}
          </p>
        )}
      </div>

      <EventFilters
        loading={loading}
        resetSignal={filterResetSignal}
        onApply={(filters) => {
          const hasAny = Object.values(filters).some((value) => Boolean(value));
          setActiveFilters(hasAny ? filters : null);
        }}
        onReset={() => setActiveFilters(null)}
      />

      {error && (
        <div
          role="alert"
          className="mt-8 flex flex-col items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center sm:flex-row sm:text-left"
        >
          <p className="text-sm font-medium text-rose-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadEvents(activeFilters)}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div
          aria-label="Loading events"
          className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
            >
              <div className="h-5 w-24 rounded-full bg-slate-200" />
              <div className="mt-5 h-6 w-3/4 rounded bg-slate-200" />
              <div className="mt-4 space-y-2">
                <div className="h-4 w-2/3 rounded bg-slate-100" />
                <div className="h-4 w-1/2 rounded bg-slate-100" />
              </div>
              <div className="mt-10 flex justify-between">
                <div className="h-8 w-20 rounded bg-slate-200" />
                <div className="h-9 w-28 rounded-lg bg-slate-200" />
              </div>
            </div>
          ))}
        </div>
      ) : events.length === 0 && !error ? (
        <div className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <CalendarX2 className="h-12 w-12 text-slate-300" />
          <h2 className="mt-4 text-lg font-bold text-slate-900">No events match your view</h2>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Try widening your search criteria or check back soon for newly announced events.
          </p>
          {activeFilters && (
            <Button
              variant="secondary"
              className="mt-5"
              onClick={() => {
                setActiveFilters(null);
                setFilterResetSignal((n) => n + 1);
              }}
            >
              Show all upcoming events
            </Button>
          )}
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              onBook={(chosen) => setSelectedEvent(chosen)}
            />
          ))}
        </div>
      )}

      <BookTicketsModal
        event={selectedEvent}
        onClose={() => setSelectedEvent(null)}
        onBooked={handleBooked}
      />
    </main>
  );
}
