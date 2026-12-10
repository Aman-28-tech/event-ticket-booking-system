/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Verifies `BookingCard` cancellation eligibility rules across CONFIRMED
 *    upcoming bookings, CANCELLED bookings, and started-event bookings.
 * 2. Why This Design Is Optimal:
 *    Tests deterministic temporal boundaries with injected `referenceNow` to
 *    confirm Cancel actions are exposed strictly when backend cancellation rules allow.
 * 3. Invariants & Trade-offs:
 *    Ensures snapshotted `totalPrice` renders cleanly alongside status badges.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BookingCard } from '../features/bookings/components/BookingCard';
import type { BookingItem } from '../shared/types/api.types';

const CONFIRMED_BOOKING: BookingItem = {
  id: 'booking-1',
  userId: 'user-1',
  eventId: 'event-1',
  tickets: 2,
  unitPrice: '35.00',
  totalPrice: '70.00',
  status: 'CONFIRMED',
  bookedAt: '2026-12-10T10:00:00.000Z',
  cancelledAt: null,
  event: {
    id: 'event-1',
    eventCode: 'EVT-BK-1',
    name: 'Cloud Engineering Summit',
    venue: 'Convention Center',
    category: 'conference',
    dateTime: '2027-05-10T09:00:00.000Z',
  },
};

describe('BookingCard', () => {
  const now = new Date('2027-04-01T12:00:00.000Z');

  it('shows active Cancel Booking button only on confirmed upcoming bookings', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    render(
      <BookingCard booking={CONFIRMED_BOOKING} onRequestCancel={onCancel} referenceNow={now} />,
    );

    expect(screen.getByText('Confirmed')).toBeInTheDocument();
    expect(screen.getByText('$70.00')).toBeInTheDocument();

    const cancelBtn = screen.getByRole('button', { name: /cancel booking/i });
    expect(cancelBtn).toBeEnabled();
    await user.click(cancelBtn);
    expect(onCancel).toHaveBeenCalledWith(CONFIRMED_BOOKING);
  });

  it('hides Cancel Booking button when booking is already CANCELLED', () => {
    render(
      <BookingCard
        booking={{
          ...CONFIRMED_BOOKING,
          status: 'CANCELLED',
          cancelledAt: '2026-12-11T10:00:00.000Z',
        }}
        onRequestCancel={vi.fn()}
        referenceNow={now}
      />,
    );

    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking/i })).toBeNull();
    expect(screen.getByText(/already cancelled/i)).toBeInTheDocument();
  });

  it('hides Cancel Booking button when the event has already started', () => {
    render(
      <BookingCard
        booking={{
          ...CONFIRMED_BOOKING,
          event: { ...CONFIRMED_BOOKING.event, dateTime: '2027-03-01T09:00:00.000Z' },
        }}
        onRequestCancel={vi.fn()}
        referenceNow={now}
      />,
    );

    expect(screen.queryByRole('button', { name: /cancel booking/i })).toBeNull();
    expect(screen.getByText(/event already started/i)).toBeInTheDocument();
  });
});
