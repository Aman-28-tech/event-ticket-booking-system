/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Exercises `LoginPage`, `RegisterPage`, `MyBookingsPage` cancellation modal
 *    flow, `AddSeatsModal` validation, and `EventFormModal` custom-category
 *    preservation using Vitest and React Testing Library.
 * 2. Why This Design Is Optimal:
 *    Closes remaining UI page/modal test gaps with deterministic mocked API
 *    boundaries while verifying real DOM interactions, validation alerts, and
 *    state updates.
 * 3. Invariants & Trade-offs:
 *    Stubs `bookingsApi` and `globalThis.fetch` without hitting live networks.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '../app/providers';
import { AppRoutes } from '../app/router';
import { AddSeatsModal } from '../features/admin/components/AddSeatsModal';
import { EventFormModal } from '../features/admin/components/EventFormModal';
import * as bookingsApi from '../features/bookings/api/bookings.api';
import { MyBookingsPage } from '../features/bookings/pages/MyBookingsPage';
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

describe('Auth Pages, MyBookingsPage & Admin Modals', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates login fields, surfaces server 401 errors, and navigates on valid login', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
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
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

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

  it('validates RegisterPage inputs and registers a new account', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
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
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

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
    await user.type(screen.getByLabelText(/email address/i), 'meera@example.com');
    await user.type(screen.getByLabelText(/password/i), 'StrongPass123!');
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
