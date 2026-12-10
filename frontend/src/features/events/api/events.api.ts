/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Typed REST client for `/api/events` and `/api/events/search` plus admin
 *    create, update, and delete mutations. Contains zero React state.
 * 2. Why This Design Is Optimal:
 *    Constructs URLSearchParams cleanly omitting blank filter keys so search
 *    queries remain minimal and predictable against backend Zod validation.
 * 3. Invariants & Trade-offs:
 *    Communicates solely with `/api/events/*` via `apiRequest`.
 */
import { apiRequest } from '../../../shared/api/http-client';
import type {
  EventItem,
  EventSearchFilters,
  UpsertEventPayload,
} from '../../../shared/types/api.types';

export function listUpcomingEvents(): Promise<EventItem[]> {
  return apiRequest<EventItem[]>('/events');
}

export function searchEvents(filters: EventSearchFilters): Promise<EventItem[]> {
  const params = new URLSearchParams();
  if (filters.name?.trim()) params.set('name', filters.name.trim());
  if (filters.venue?.trim()) params.set('venue', filters.venue.trim());
  if (filters.category?.trim()) params.set('category', filters.category.trim());
  if (filters.startDate?.trim()) params.set('startDate', filters.startDate.trim());
  if (filters.endDate?.trim()) params.set('endDate', filters.endDate.trim());
  if (filters.minPrice?.trim()) params.set('minPrice', filters.minPrice.trim());
  if (filters.maxPrice?.trim()) params.set('maxPrice', filters.maxPrice.trim());

  const query = params.toString();
  return apiRequest<EventItem[]>(query ? `/events/search?${query}` : '/events/search');
}

export function createEvent(payload: UpsertEventPayload): Promise<EventItem> {
  return apiRequest<EventItem>('/events', {
    method: 'POST',
    body: payload,
  });
}

export function updateEvent(
  eventId: string,
  payload: Partial<UpsertEventPayload>,
): Promise<EventItem> {
  return apiRequest<EventItem>(`/events/${eventId}`, {
    method: 'PUT',
    body: payload,
  });
}

export function deleteEvent(eventId: string): Promise<{ deleted: boolean; id: string }> {
  return apiRequest<{ deleted: boolean; id: string }>(`/events/${eventId}`, {
    method: 'DELETE',
  });
}
