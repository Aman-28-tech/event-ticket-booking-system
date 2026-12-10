/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Admin-only event management console supporting create, update, delete (with
 *    confirmation dialog), and atomic seat replenishment.
 * 2. Why This Design Is Optimal:
 *    Queries `/events/search` so admins can inspect and manage all catalog events
 *    (upcoming and historical) while guarding UI actions cleanly behind `AdminRoute`.
 * 3. Invariants & Trade-offs:
 *    All write mutations still require valid ADMIN JWT on the backend (`requireRole('ADMIN')`).
 */
import { Pencil, Plus, PlusCircle, ShieldCheck, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../../../app/providers';
import { ApiClientError } from '../../../shared/api/http-client';
import { Badge } from '../../../shared/components/Badge';
import { Button } from '../../../shared/components/Button';
import { Modal } from '../../../shared/components/Modal';
import type { EventItem, UpsertEventPayload } from '../../../shared/types/api.types';
import {
  formatCategoryLabel,
  formatCurrency,
  formatEventDateTime,
  getCategoryBadgeVariant,
} from '../../../shared/utils/formatters';
import { addEventSeats } from '../../bookings/api/bookings.api';
import {
  createEvent,
  deleteEvent,
  searchEvents,
  updateEvent,
} from '../../events/api/events.api';
import { AddSeatsModal } from '../components/AddSeatsModal';
import { EventFormModal } from '../components/EventFormModal';

function sortEventsByDate(items: readonly EventItem[]): EventItem[] {
  return [...items].sort(
    (a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime(),
  );
}

export function AdminEventsPage() {
  const { showToast } = useToast();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [seatsEvent, setSeatsEvent] = useState<EventItem | null>(null);
  const [deletingEvent, setDeletingEvent] = useState<EventItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await searchEvents({});
      setEvents(data);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load events catalog.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const handleUpsert = async (payload: UpsertEventPayload, eventId?: string) => {
    if (eventId) {
      const updated = await updateEvent(eventId, payload);
      setEvents((prev) =>
        sortEventsByDate(prev.map((e) => (e.id === updated.id ? updated : e))),
      );
      showToast(`Updated "${updated.name}".`, 'success');
    } else {
      const created = await createEvent(payload);
      setEvents((prev) => sortEventsByDate([...prev, created]));
      showToast(`Created "${created.name}".`, 'success');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingEvent) {
      return;
    }
    setDeleting(true);
    try {
      await deleteEvent(deletingEvent.id);
      setEvents((prev) => prev.filter((e) => e.id !== deletingEvent.id));
      showToast(`Deleted "${deletingEvent.name}".`, 'success');
      setDeletingEvent(null);
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.message : 'Failed to delete event.',
        'error',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Administrator Controls
          </div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
            Admin Event Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Create events, update pricing or schedules, replenish seats, or retire listings.
          </p>
        </div>

        <Button
          onClick={() => {
            setEditingEvent(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Create Event
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 p-5"
        >
          <p className="text-sm font-medium text-rose-800">{error}</p>
          <Button variant="secondary" onClick={() => void loadCatalog()}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <p className="text-base font-semibold text-slate-800">No events in catalog yet</p>
          <p className="mt-1 text-sm text-slate-500">
            Create your first event to start accepting ticket bookings.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Event</th>
                  <th className="px-5 py-3.5">Venue &amp; Schedule</th>
                  <th className="px-5 py-3.5">Price</th>
                  <th className="px-5 py-3.5">Seats</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((event) => (
                  <tr key={event.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <div className="font-bold text-slate-900">{event.name}</div>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="font-mono text-xs text-slate-500">{event.eventCode}</span>
                        <Badge variant={getCategoryBadgeVariant(event.category)}>
                          {formatCategoryLabel(event.category)}
                        </Badge>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-slate-600">
                      <div className="font-medium text-slate-800">{event.venue}</div>
                      <div className="text-xs text-slate-500">
                        {formatEventDateTime(event.dateTime)}
                      </div>
                    </td>
                    <td className="px-5 py-4 font-bold text-slate-900">
                      {formatCurrency(event.ticketPrice)}
                    </td>
                    <td className="px-5 py-4">
                      <Badge variant={event.seatsAvailable > 0 ? 'emerald' : 'rose'}>
                        {event.seatsAvailable}
                      </Badge>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setSeatsEvent(event)}
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          Add Seats
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setEditingEvent(event);
                            setFormOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          aria-label={`Delete ${event.name}`}
                          onClick={() => setDeletingEvent(event)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <EventFormModal
        isOpen={formOpen}
        editingEvent={editingEvent}
        onClose={() => {
          setFormOpen(false);
          setEditingEvent(null);
        }}
        onSubmit={handleUpsert}
      />

      <AddSeatsModal
        event={seatsEvent}
        onClose={() => setSeatsEvent(null)}
        submitSeats={addEventSeats}
        onSeatsAdded={(updated) => {
          setEvents((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
          setSeatsEvent(null);
          showToast(
            `Seats updated: ${updated.name} now has ${updated.seatsAvailable} seats.`,
            'success',
          );
        }}
      />

      <Modal
        isOpen={Boolean(deletingEvent)}
        onClose={() => setDeletingEvent(null)}
        title="Delete Event"
        subtitle={deletingEvent?.eventCode}
      >
        {deletingEvent && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Are you sure you want to permanently delete{' '}
              <strong className="text-slate-900">{deletingEvent.name}</strong>? Any associated
              booking records will also be removed via cascade.
            </p>
            <div className="flex justify-end gap-3">
              <Button variant="secondary" onClick={() => setDeletingEvent(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={deleting}
                onClick={() => void handleConfirmDelete()}
              >
                Delete Event
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </main>
  );
}
