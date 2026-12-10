/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Exercises `LoginPage`, `RegisterPage` (including duplicate `409` feedback),
 *    `MyBookingsPage` cancellation modal flow, `AdminEventsPage` delete confirmation
 *    and category badge parity, `AddSeatsModal`, and `EventFormModal`.
 * 2. Why This Design Is Optimal:
 *    Uses URL/method-routed fetch handlers instead of fragile positional response
 *    queues, keeping HTTP boundary assertions deterministic regardless of render order.
 * 3. Invariants & Trade-offs:
 *    Resets localStorage and module spies after every test to guarantee full
 *    isolation across authentication state transitions.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '../app/providers';
import { AppRoutes } from '../app/router';
import { AddSeatsModal } from '../features/admin/components/AddSeatsModal';
import { EventFormModal } from '../features/admin/components/EventFormModal';
import { AdminEventsPage } from '../features/admin/pages/AdminEventsPage';
import * as bookingsApi from '../features/bookings/api/bookings.api';
import { MyBookingsPage } from '../features/bookings/pages/MyBookingsPage';
import * as eventsApi from '../features/events/api/events.api';
import type { BookingItem, EventItem } from '../shared/types/api.types';

const SAMPLE_EVENT: EventItem = {
  id: 'evt-custom-1',
  eventCode: 'EVT-WORKSHOP',
  name: 'Distributed Systems Workshop',
  venue: 'Tech Park Auditorium',
  category: 'workshop',
  dateTime: '2027-08-20T14:00:00.000Z',
  ticketPrice: '75.00',
  seatsAvailable: 20,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

const CATALOG_EVENTS: readonly EventItem[] = [
  {
    ...SAMPLE_EVENT,
    id: 'evt-conf-1',
    eventCode: 'EVT-CONF-1',
    name: 'Cloud Architecture Forum',
    category: 'conference',
  },
  {
    ...SAMPLE_EVENT,
    id: 'evt-sport-1',
    eventCode: 'EVT-SPORT-1',
    name: 'Championship Finals',
    category: 'sports',
  },
  {
    ...SAMPLE_EVENT,
    id: 'evt-theatre-1',
    eventCode: 'EVT-THEATRE-1',
    name: 'Hamlet Revival',
    category: 'theatre',
  },
  SAMPLE_EVENT,
];

const UPCOMING_BOOKING: BookingItem = {
  id: 'bk-cancel-1',
  userId: 'u-1',
  eventId: 'evt-1',
  tickets: 2,
  unitPrice: '50.00',
  totalPrice: '100.00',
  status: 'CONFIRMED',
  bookedAt: '2026-12-10T10:00:00.000Z',
  cancelledAt: null,
  event: {
    id: 'evt-1',
    eventCode: 'EVT-CONF-1',
    name: 'Cloud Architecture Forum',
    venue: 'Convention Center',
    category: 'conference',
    dateTime: '2027-07-15T10:00:00.000Z',
  },
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function installFetchRouter(
  handler: (path: string, method: string, body: Record<string, unknown> | null) => Response,
) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const path = new URL(rawUrl, 'http://localhost:4000').pathname;
    const method = (init?.method ?? 'GET').toUpperCase();
    const rawBody = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    return handler(path, method, rawBody);
  });
}

describe('Auth Pages, MyBookingsPage & Admin Modals', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('validates login fields, surfaces server 401 errors, and navigates on valid login', async () => {
    const user = userEvent.setup();
    installFetchRouter((path, method, body) => {
      if (path.endsWith('/auth/login') && method === 'POST') {
        if (body?.password === 'WrongPass123!') {
          return jsonResponse(
            {
              success: false,
              error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
            },
            401,
          );
        }
        return jsonResponse({
          success: true,
          data: {
            token: 'valid-jwt',
            user: {
              id: 'u-1',
              name: 'Aarav',
              email: 'aarav@example.com',
              role: 'USER',
              createdAt: '2026-12-10T00:00:00.000Z',
            },
          },
        });
      }
      if (path.endsWith('/events') && method === 'GET') {
        return jsonResponse({ success: true, data: [] });
      }
      return jsonResponse({ success: false, error: { code: 'NOT_FOUND', message: 'Unexpected route' } }, 404);
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(screen.getByText(/please enter a valid email address/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/email address/i), 'aarav@example.com');
    await user.type(screen.getByLabelText(/password/i), 'WrongPass123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');

    await user.clear(screen.getByLabelText(/password/i));
    await user.type(screen.getByLabelText(/password/i), 'RightPass123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('heading', { name: /upcoming events/i })).toBeInTheDocument();
  });

  it('validates RegisterPage inputs, displays 409 duplicate errors, and registers a new account', async () => {
    const user = userEvent.setup();
    installFetchRouter((path, method, body) => {
      if (path.endsWith('/auth/register') && method === 'POST') {
        if (body?.email === 'existing@example.com') {
          return jsonResponse(
            {
              success: false,
              error: {
                code: 'EMAIL_ALREADY_EXISTS',
                message: 'An account with this email already exists',
              },
            },
            409,
          );
        }
        return jsonResponse(
          {
            success: true,
            data: {
              token: 'new-jwt',
              user: {
                id: 'u-2',
                name: 'Meera Patel',
                email: 'meera@example.com',
                role: 'USER',
                createdAt: '2026-12-10T00:00:00.000Z',
              },
            },
          },
          201,
        );
      }
      if (path.endsWith('/events') && method === 'GET') {
        return jsonResponse({ success: true, data: [] });
      }
      return jsonResponse({ success: false, error: { code: 'NOT_FOUND', message: 'Unexpected route' } }, 404);
    });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByText(/full name must be at least 2 characters/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/full name/i), 'Meera Patel');
    await user.type(screen.getByLabelText(/email address/i), 'existing@example.com');
    await user.type(screen.getByLabelText(/password/i), 'StrongPass123!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists',
    );
    expect(screen.getByRole('heading', { name: /create your account/i })).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/email address/i));
    await user.type(screen.getByLabelText(/email address/i), 'meera@example.com');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByRole('heading', { name: /upcoming events/i })).toBeInTheDocument();
  });

  it('executes MyBookingsPage cancel confirmation flow and updates status to Cancelled', async () => {
    const user = userEvent.setup();
    vi.spyOn(bookingsApi, 'getMyBookings').mockResolvedValue([UPCOMING_BOOKING]);
    const cancelSpy = vi.spyOn(bookingsApi, 'cancelBooking').mockResolvedValue({
      ...UPCOMING_BOOKING,
      status: 'CANCELLED',
      cancelledAt: '2026-12-11T01:00:00.000Z',
    });

    render(
      <MemoryRouter>
        <AppProviders>
          <MyBookingsPage />
        </AppProviders>
      </MemoryRouter>,
    );

    await screen.findByText('Cloud Architecture Forum');
    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /confirm cancellation/i }));

    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith(UPCOMING_BOOKING.id);
      expect(screen.getByText('Cancelled')).toBeInTheDocument();
    });
  });

  it('renders category badge variants matching EventCard and supports safe delete confirmation in AdminEventsPage', async () => {
    const user = userEvent.setup();
    vi.spyOn(eventsApi, 'searchEvents').mockResolvedValue([...CATALOG_EVENTS]);
    const deleteSpy = vi
      .spyOn(eventsApi, 'deleteEvent')
      .mockResolvedValue({ deleted: true, id: 'evt-conf-1' });

    render(
      <MemoryRouter>
        <AppProviders>
          <AdminEventsPage />
        </AppProviders>
      </MemoryRouter>,
    );

    await screen.findByText('Cloud Architecture Forum');

    expect(screen.getByText('Conference')).toHaveClass('bg-slate-100');
    expect(screen.getByText('Sports')).toHaveClass('bg-emerald-50');
    expect(screen.getByText('Theatre')).toHaveClass('bg-amber-50');
    expect(screen.getByText('Workshop')).toHaveClass('bg-brand-50');

    await user.click(screen.getByRole('button', { name: 'Delete Cloud Architecture Forum' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));

    expect(deleteSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Cloud Architecture Forum')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete Cloud Architecture Forum' }));
    await user.click(screen.getByRole('button', { name: /delete event/i }));

    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith('evt-conf-1');
      expect(screen.queryByText('Cloud Architecture Forum')).not.toBeInTheDocument();
    });
  });

  it('validates AddSeatsModal positive integer rule and submits valid seat counts', async () => {
    const user = userEvent.setup();
    const submitSeats = vi.fn().mockResolvedValue({ ...SAMPLE_EVENT, seatsAvailable: 70 });
    const onSeatsAdded = vi.fn();

    render(
      <AddSeatsModal
        event={SAMPLE_EVENT}
        onClose={vi.fn()}
        submitSeats={submitSeats}
        onSeatsAdded={onSeatsAdded}
      />,
    );

    const input = screen.getByLabelText(/additional seats/i);
    fireEvent.change(input, { target: { value: '0' } });
    await user.click(screen.getByRole('button', { name: /add seats/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 1/i);
    expect(submitSeats).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '50' } });
    await user.click(screen.getByRole('button', { name: /add seats/i }));
    await waitFor(() => {
      expect(submitSeats).toHaveBeenCalledWith(SAMPLE_EVENT.id, 50);
      expect(onSeatsAdded).toHaveBeenCalled();
    });
  });

  it('preserves and displays custom API-created categories when editing an event in EventFormModal', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <EventFormModal
        isOpen={true}
        editingEvent={SAMPLE_EVENT}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    const categorySelect = screen.getByLabelText(/category/i);
    expect(categorySelect).toHaveValue('workshop');
    expect(screen.getByRole('option', { name: 'Workshop' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'workshop' }),
        SAMPLE_EVENT.id,
      );
    });
  });
});
