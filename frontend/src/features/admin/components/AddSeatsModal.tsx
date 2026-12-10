/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Admin modal dialog for atomically adding seats (`POST /events/:id/add-seats`)
 *    to an existing event.
 * 2. Why This Design Is Optimal:
 *    Validates positive whole-number seat increments client-side before sending
 *    the request and displays resulting updated inventory cleanly.
 * 3. Invariants & Trade-offs:
 *    Rejects zero, negative, or fractional counts locally and relies on backend
 *    RBAC + atomic SQL increment for concurrency safety.
 */
import { PlusCircle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../../shared/api/http-client';
import { Button } from '../../../shared/components/Button';
import { Input } from '../../../shared/components/Input';
import { Modal } from '../../../shared/components/Modal';
import type { EventItem } from '../../../shared/types/api.types';

export interface AddSeatsModalProps {
  readonly event: EventItem | null;
  readonly onClose: () => void;
  readonly onSeatsAdded: (updated: EventItem) => void;
  readonly submitSeats: (eventId: string, seats: number) => Promise<EventItem>;
}

export function AddSeatsModal({
  event,
  onClose,
  onSeatsAdded,
  submitSeats,
}: AddSeatsModalProps) {
  const [seatsInput, setSeatsInput] = useState('50');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSeatsInput('50');
    setError(null);
  }, [event?.id]);

  if (!event) {
    return null;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = Number(seatsInput);
    if (seatsInput.trim() === '' || !Number.isInteger(parsed) || parsed < 1) {
      setError('Seats to add must be a positive whole integer of at least 1.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await submitSeats(event.id, parsed);
      onSeatsAdded(updated);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to add seats right now.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(event)}
      onClose={onClose}
      title="Add Seats"
      subtitle={`${event.name} · Currently ${event.seatsAvailable} seats available`}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <Input
          label="Additional Seats"
          type="number"
          min={1}
          step={1}
          value={seatsInput}
          onChange={(e) => setSeatsInput(e.target.value)}
          error={error ?? undefined}
          helperText="Enter a whole number of seats to release into live inventory."
        />

        <div className="flex justify-end gap-3 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            <PlusCircle className="h-4 w-4" />
            Add Seats
          </Button>
        </div>
      </form>
    </Modal>
  );
}
