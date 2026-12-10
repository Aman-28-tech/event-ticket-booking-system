/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Admin modal dialog supporting both Event Creation and Event Editing with
 *    field validation, category selection, and ISO-8601 UTC conversion.
 * 2. Why This Design Is Optimal:
 *    Sharing one form modal between Create and Edit modes eliminates duplicated
 *    input markup while formatting local `datetime-local` values cleanly to UTC.
 * 3. Invariants & Trade-offs:
 *    Enforces non-negative two-decimal price and whole-integer seat counts
 *    client-side and surfaces server `409 DUPLICATE_EVENT_CODE` errors inline.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../../shared/api/http-client';
import { Button } from '../../../shared/components/Button';
import { Input } from '../../../shared/components/Input';
import { Modal } from '../../../shared/components/Modal';
import type { EventItem, UpsertEventPayload } from '../../../shared/types/api.types';
import { toLocalDateTimeInputValue } from '../../../shared/utils/formatters';

export interface EventFormModalProps {
  readonly isOpen: boolean;
  readonly editingEvent: EventItem | null;
  readonly onClose: () => void;
  readonly onSubmit: (payload: UpsertEventPayload, eventId?: string) => Promise<void>;
}

const PRESET_CATEGORIES = ['concert', 'conference', 'sports', 'theatre'] as const;

export function EventFormModal({
  isOpen,
  editingEvent,
  onClose,
  onSubmit,
}: EventFormModalProps) {
  const [eventCode, setEventCode] = useState('');
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [category, setCategory] = useState('concert');
  const [dateTimeLocal, setDateTimeLocal] = useState('');
  const [ticketPrice, setTicketPrice] = useState('');
  const [seatsAvailable, setSeatsAvailable] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const categoryOptions = useMemo(() => {
    const existing = editingEvent?.category.trim().toLowerCase();
    if (existing && !PRESET_CATEGORIES.includes(existing as (typeof PRESET_CATEGORIES)[number])) {
      return [existing, ...PRESET_CATEGORIES];
    }
    return [...PRESET_CATEGORIES];
  }, [editingEvent]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setServerError(null);
    setFieldError(null);
    if (editingEvent) {
      setEventCode(editingEvent.eventCode);
      setName(editingEvent.name);
      setVenue(editingEvent.venue);
      setCategory(editingEvent.category.trim().toLowerCase());
      setDateTimeLocal(toLocalDateTimeInputValue(editingEvent.dateTime));
      setTicketPrice(editingEvent.ticketPrice);
      setSeatsAvailable(String(editingEvent.seatsAvailable));
    } else {
      setEventCode('');
      setName('');
      setVenue('');
      setCategory('concert');
      setDateTimeLocal('');
      setTicketPrice('49.00');
      setSeatsAvailable('100');
    }
  }, [isOpen, editingEvent]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setFieldError(null);

    if (eventCode.trim().length < 2 || name.trim().length < 2 || venue.trim().length < 2) {
      setFieldError('Event code, name, and venue must each be at least 2 characters.');
      return;
    }

    const parsedDate = new Date(dateTimeLocal);
    if (!dateTimeLocal || Number.isNaN(parsedDate.getTime())) {
      setFieldError('Please select a valid event date and time.');
      return;
    }

    if (!/^\d+(\.\d{1,2})?$/.test(ticketPrice.trim())) {
      setFieldError('Ticket price must be a non-negative number with up to 2 decimal places.');
      return;
    }

    const seatsNum = Number(seatsAvailable);
    if (seatsAvailable.trim() === '' || !Number.isInteger(seatsNum) || seatsNum < 0) {
      setFieldError('Seats available must be a non-negative whole integer.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(
        {
          eventCode: eventCode.trim().toUpperCase(),
          name: name.trim(),
          venue: venue.trim(),
          category: category.trim().toLowerCase(),
          dateTime: parsedDate.toISOString(),
          ticketPrice: ticketPrice.trim(),
          seatsAvailable: seatsNum,
        },
        editingEvent?.id,
      );
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      } else {
        setServerError('Unable to save event. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingEvent ? 'Edit Event' : 'Create New Event'}
      subtitle={editingEvent ? `Editing ${editingEvent.eventCode}` : 'Publish an event to ticket inventory'}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {(serverError || fieldError) && (
          <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
            {serverError ?? fieldError}
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Event Code"
            placeholder="EVT-2027-INDIE"
            value={eventCode}
            onChange={(e) => setEventCode(e.target.value)}
          />
          <div className="space-y-1.5">
            <label htmlFor="event-category" className="block text-sm font-medium text-slate-700">
              Category
            </label>
            <select
              id="event-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-200"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat.charAt(0).toUpperCase() + cat.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Input
          label="Event Name"
          placeholder="Neon Horizon Tour"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          label="Venue"
          placeholder="NCPA Theatre, Mumbai"
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
        />
        <Input
          label="Date & Time"
          type="datetime-local"
          value={dateTimeLocal}
          onChange={(e) => setDateTimeLocal(e.target.value)}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input
            label="Ticket Price ($)"
            type="number"
            min="0"
            step="0.01"
            value={ticketPrice}
            onChange={(e) => setTicketPrice(e.target.value)}
          />
          <Input
            label="Seats Available"
            type="number"
            min="0"
            step="1"
            value={seatsAvailable}
            onChange={(e) => setSeatsAvailable(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {editingEvent ? 'Save Changes' : 'Create Event'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
