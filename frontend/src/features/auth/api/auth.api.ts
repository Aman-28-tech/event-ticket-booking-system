/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Provides the typed API adapter for authentication endpoints (`/auth/register`
 *    and `/auth/login`). Contains zero React state or DOM logic.
 * 2. Why This Design Is Optimal:
 *    Passing `skipAuth: true` prevents stale tokens in localStorage from being
 *    sent on login/register attempts and centralizes auth payload types.
 * 3. Invariants & Trade-offs:
 *    Communicates exclusively through `apiRequest` (`/api/auth/*`).
 */
import { apiRequest } from '../../../shared/api/http-client';
import type { AuthPayload } from '../../../shared/types/api.types';

export interface LoginCredentials {
  readonly email: string;
  readonly password: string;
}

export interface RegisterCredentials {
  readonly name: string;
  readonly email: string;
  readonly password: string;
}

export function loginUser(credentials: LoginCredentials): Promise<AuthPayload> {
  return apiRequest<AuthPayload>('/auth/login', {
    method: 'POST',
    body: credentials,
    skipAuth: true,
  });
}

export function registerUser(credentials: RegisterCredentials): Promise<AuthPayload> {
  return apiRequest<AuthPayload>('/auth/register', {
    method: 'POST',
    body: credentials,
    skipAuth: true,
  });
}
