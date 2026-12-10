/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Typed REST client for booking and seat-inventory endpoints (`/events/:id/book`,
 *    `/events/:id/add-seats`, `/bookings/me`, `/bookings/:id/cancel`).
 * 2. Why This Design Is Optimal:
 *    Centralizes request routes and payload shapes so modals and pages depend on
 *    strict TypeScript interfaces instead of inline URL strings.
 * 3. Invariants & Trade-offs:
 *    Requires an active Bearer JWT attached by `apiRequest`.
 */
import { apiRequest } from '../../../shared/api/http-client';
import type { BookingItem, EventItem } from '../../../shared/types/api.types';

export function bookTickets(eventId: string, tickets: number): Promise<BookingItem> {
  return apiRequest<BookingItem>(`/events/${eventId}/book`, {
    method: 'POST',
    body: { tickets },
  });
}

export function addEventSeats(eventId: string, seats: number): Promise<EventItem> {
  return apiRequest<EventItem>(`/events/${eventId}/add-seats`, {
    method: 'POST',
    body: { seats },
  });
}

export function getMyBookings(): Promise<BookingItem[]> {
  return apiRequest<BookingItem[]>('/bookings/me');
}

export function cancelBooking(bookingId: string): Promise<BookingItem> {
  return apiRequest<BookingItem>(`/bookings/${bookingId}/cancel`, {
    method: 'POST',
  });
}
