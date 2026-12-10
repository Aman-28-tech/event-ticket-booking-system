/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Exercises page-level interactions across `EventsDashboardPage` (empty-state
 *    filter reset synchronization) and `AdminEventsPage` (chronological re-sort
 *    after editing an event's schedule).
 * 2. Why This Design Is Optimal:
 *    Targets the exact multi-component state transitions that isolated card
 *    specs cannot catch, mocking only the typed API client modules.
 * 3. Invariants & Trade-offs:
 *    Wraps pages with `MemoryRouter` and `AppProviders` to verify toast and
 *    auth integration realistically.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '../app/providers';
import { AdminEventsPage } from '../features/admin/pages/AdminEventsPage';
import * as eventsApi from '../features/events/api/events.api';
import { EventsDashboardPage } from '../features/events/pages/EventsDashboardPage';
import type { EventItem } from '../shared/types/api.types';

const EVENT_EARLY: EventItem = {
  id: 'evt-early',
  eventCode: 'EVT-EARLY',
  name: 'Early Acoustic Show',
  venue: 'Hall A',
  category: 'concert',
  dateTime: '2027-03-01T18:00:00.000Z',
  ticketPrice: '40.00',
  seatsAvailable: 50,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

const EVENT_LATE: EventItem = {
  id: 'evt-late',
  eventCode: 'EVT-LATE',
  name: 'Late Tech Conference',
  venue: 'Hall B',
  category: 'conference',
  dateTime: '2027-06-01T09:00:00.000Z',
  ticketPrice: '120.00',
  seatsAvailable: 100,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

describe('Page State Synchronization Specs', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('clears EventFilters inputs when clicking "Show all upcoming events" from empty search state', async () => {
    const user = userEvent.setup();
    vi.spyOn(eventsApi, 'listUpcomingEvents').mockResolvedValue([EVENT_EARLY]);
    vi.spyOn(eventsApi, 'searchEvents').mockResolvedValue([]);

    render(
      <MemoryRouter>
        <AppProviders>
          <EventsDashboardPage />
        </AppProviders>
      </MemoryRouter>,
    );

    await screen.findByText('Early Acoustic Show');

    const nameInput = screen.getByLabelText(/event name/i);
    await user.type(nameInput, 'Nonexistent');
    await user.click(screen.getByRole('button', { name: /apply/i }));

    const resetFromEmpty = await screen.findByRole('button', {
      name: /show all upcoming events/i,
    });
    await user.click(resetFromEmpty);

    await waitFor(() => {
      expect(nameInput).toHaveValue('');
      expect(screen.getByText('Early Acoustic Show')).toBeInTheDocument();
    });
  });

  it('re-sorts AdminEventsPage chronologically when an event date is moved later', async () => {
    const user = userEvent.setup();
    vi.spyOn(eventsApi, 'searchEvents').mockResolvedValue([EVENT_EARLY, EVENT_LATE]);
    vi.spyOn(eventsApi, 'updateEvent').mockResolvedValue({
      ...EVENT_EARLY,
      dateTime: '2027-09-01T18:00:00.000Z',
    });

    render(
      <MemoryRouter>
        <AppProviders>
          <AdminEventsPage />
        </AppProviders>
      </MemoryRouter>,
    );

    await screen.findByText('Early Acoustic Show');

    const editButtons = screen.getAllByRole('button', { name: /edit/i });
    const firstEdit = editButtons[0];
    if (!firstEdit) {
      throw new Error('Expected Edit button');
    }
    await user.click(firstEdit);

    const dateInput = screen.getByLabelText(/date & time/i);
    await user.clear(dateInput);
    await user.type(dateInput, '2027-09-01T18:00');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      const rows = screen.getAllByRole('row');
      // Row 0 is header; row 1 should now be Late Tech Conference (June) before Early Acoustic Show (Sept)
      expect(rows[1]).toHaveTextContent('Late Tech Conference');
      expect(rows[2]).toHaveTextContent('Early Acoustic Show');
    });
  });
});
