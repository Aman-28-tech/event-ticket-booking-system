/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Verifies `EventCard` availability states and Book button disable rules
 *    for open, sold-out, and already-started events.
 * 2. Why This Design Is Optimal:
 *    Uses deterministic `referenceNow` injection so temporal tests never depend
 *    on wall-clock timing flakiness.
 * 3. Invariants & Trade-offs:
 *    Asserts both disabled DOM state (`toBeDisabled()`) and semantic badges.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EventCard } from '../features/events/components/EventCard';
import type { EventItem } from '../shared/types/api.types';

const BASE_EVENT: EventItem = {
  id: 'evt-1',
  eventCode: 'EVT-TEST-1',
  name: 'Midnight Symphony',
  venue: 'Grand Arena',
  category: 'concert',
  dateTime: '2027-05-01T19:00:00.000Z',
  ticketPrice: '49.50',
  seatsAvailable: 25,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

describe('EventCard', () => {
  const now = new Date('2027-04-01T12:00:00.000Z');

  it('enables Book button and triggers onBook for upcoming event with seats', async () => {
    const user = userEvent.setup();
    const onBook = vi.fn();

    render(<EventCard event={BASE_EVENT} onBook={onBook} referenceNow={now} />);

    const bookBtn = screen.getByRole('button', { name: /book tickets for midnight symphony/i });
    expect(bookBtn).toBeEnabled();
    expect(screen.getByText('25 seats left')).toBeInTheDocument();

    await user.click(bookBtn);
    expect(onBook).toHaveBeenCalledWith(BASE_EVENT);
  });

  it('disables Book button and shows Sold Out badge when seatsAvailable is 0', () => {
    const onBook = vi.fn();
    render(
      <EventCard
        event={{ ...BASE_EVENT, seatsAvailable: 0 }}
        onBook={onBook}
        referenceNow={now}
      />,
    );

    const bookBtn = screen.getByRole('button', { name: /sold out/i });
    expect(bookBtn).toBeDisabled();
    expect(screen.getAllByText('Sold Out').length).toBeGreaterThanOrEqual(1);
  });

  it('disables Book button and shows Event Started when dateTime has passed', () => {
    const onBook = vi.fn();
    render(
      <EventCard
        event={{ ...BASE_EVENT, dateTime: '2027-03-20T19:00:00.000Z' }}
        onBook={onBook}
        referenceNow={now}
      />,
    );

    const bookBtn = screen.getByRole('button', { name: /event started/i });
    expect(bookBtn).toBeDisabled();
    expect(screen.getAllByText('Event Started').length).toBeGreaterThanOrEqual(1);
  });
});
