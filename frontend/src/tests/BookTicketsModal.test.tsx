/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Verifies `BookTicketsModal` whole-number validation, live cent-accurate
 *    subtotal calculation, and submission delegation to the bookings API client.
 * 2. Why This Design Is Optimal:
 *    Mocks only `bookTickets` network transport to validate exact UI constraints
 *    (rejecting 0, fractional quantities, and exceeding seatsAvailable) fast.
 * 3. Invariants & Trade-offs:
 *    Asserts invalid quantities produce accessible `role="alert"` diagnostics
 *    without calling the backend API.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as bookingsApi from '../features/bookings/api/bookings.api';
import { BookTicketsModal } from '../features/events/components/BookTicketsModal';
import type { BookingItem, EventItem } from '../shared/types/api.types';

const SAMPLE_EVENT: EventItem = {
  id: 'evt-modal-1',
  eventCode: 'EVT-MODAL',
  name: 'Jazz Fusion Live',
  venue: 'NCPA Hall',
  category: 'concert',
  dateTime: '2027-06-01T18:30:00.000Z',
  ticketPrice: '19.99',
  seatsAvailable: 4,
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
};

describe('BookTicketsModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('computes live total preview accurately and submits valid whole integer tickets', async () => {
    const user = userEvent.setup();
    const mockBooking: BookingItem = {
      id: 'bk-1',
      userId: 'u-1',
      eventId: SAMPLE_EVENT.id,
      tickets: 3,
      unitPrice: '19.99',
      totalPrice: '59.97',
      status: 'CONFIRMED',
      bookedAt: '2026-12-10T18:00:00.000Z',
      cancelledAt: null,
      event: {
        id: SAMPLE_EVENT.id,
        eventCode: SAMPLE_EVENT.eventCode,
        name: SAMPLE_EVENT.name,
        venue: SAMPLE_EVENT.venue,
        category: SAMPLE_EVENT.category,
        dateTime: SAMPLE_EVENT.dateTime,
      },
    };
    const bookSpy = vi.spyOn(bookingsApi, 'bookTickets').mockResolvedValue(mockBooking);
    const onBooked = vi.fn();

    render(<BookTicketsModal event={SAMPLE_EVENT} onClose={vi.fn()} onBooked={onBooked} />);

    const qtyInput = screen.getByLabelText(/number of tickets/i);
    await user.clear(qtyInput);
    await user.type(qtyInput, '3');

    expect(screen.getByText('$59.97')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    await waitFor(() => {
      expect(bookSpy).toHaveBeenCalledWith(SAMPLE_EVENT.id, 3);
      expect(onBooked).toHaveBeenCalledWith(mockBooking);
    });
  });

  it('rejects 0, fractional, or over-capacity ticket values without calling API', async () => {
    const user = userEvent.setup();
    const bookSpy = vi.spyOn(bookingsApi, 'bookTickets');

    render(<BookTicketsModal event={SAMPLE_EVENT} onClose={vi.fn()} onBooked={vi.fn()} />);

    const qtyInput = screen.getByLabelText(/number of tickets/i);

    fireEvent.change(qtyInput, { target: { value: '0' } });
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 1/i);
    expect(bookSpy).not.toHaveBeenCalled();

    fireEvent.change(qtyInput, { target: { value: '1.5' } });
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/whole number/i);
    expect(bookSpy).not.toHaveBeenCalled();

    fireEvent.change(qtyInput, { target: { value: '10' } });
    await user.click(screen.getByRole('button', { name: /confirm booking/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/only 4 seats/i);
    expect(bookSpy).not.toHaveBeenCalled();
  });
});
