/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Declares strict TypeScript Data Transfer Objects (DTOs) and API envelopes
 *    mirroring `docs/API_CONTRACT.md`. Contains zero runtime logic.
 * 2. Why This Design Is Optimal:
 *    Shared strict interfaces prevent structural drift between backend JSON
 *    payloads, API client modules, React state hooks, and component tests.
 * 3. Invariants & Trade-offs:
 *    Monetary fields (`ticketPrice`, `unitPrice`, `totalPrice`) remain strings
 *    matching backend `DECIMAL(10, 2)` serialization to prevent precision loss.
 */
export type UserRole = 'USER' | 'ADMIN';
export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export interface AuthUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly createdAt: string;
}

export interface AuthPayload {
  readonly token: string;
  readonly user: AuthUser;
}

export interface EventItem {
  readonly id: string;
  readonly eventCode: string;
  readonly name: string;
  readonly venue: string;
  readonly category: string;
  readonly dateTime: string;
  readonly ticketPrice: string;
  readonly seatsAvailable: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface EventSearchFilters {
  readonly name?: string;
  readonly venue?: string;
  readonly category?: string;
  readonly startDate?: string;
  readonly endDate?: string;
  readonly minPrice?: string;
  readonly maxPrice?: string;
}

export interface UpsertEventPayload {
  readonly eventCode: string;
  readonly name: string;
  readonly venue: string;
  readonly category: string;
  readonly dateTime: string;
  readonly ticketPrice: string;
  readonly seatsAvailable: number;
}

export interface BookingEventSummary {
  readonly id: string;
  readonly eventCode: string;
  readonly name: string;
  readonly venue: string;
  readonly category: string;
  readonly dateTime: string;
}

export interface BookingItem {
  readonly id: string;
  readonly userId: string;
  readonly eventId: string;
  readonly tickets: number;
  readonly unitPrice: string;
  readonly totalPrice: string;
  readonly status: BookingStatus;
  readonly bookedAt: string;
  readonly cancelledAt: string | null;
  readonly event: BookingEventSummary;
}

export interface ApiErrorDetail {
  readonly field: string;
  readonly message: string;
}

export interface ApiErrorBody {
  readonly code: string;
  readonly message: string;
  readonly details?: readonly ApiErrorDetail[];
}

export interface ApiSuccessResponse<T> {
  readonly success: true;
  readonly data: T;
}

export interface ApiErrorResponse {
  readonly success: false;
  readonly error: ApiErrorBody;
  readonly requestId?: string;
}
