/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Provides the typed Fetch wrapper communicating exclusively with the
 *    Express REST API (`/api/*`). Automatically attaches Bearer JWTs and
 *    normalizes structured error envelopes into `ApiClientError`.
 * 2. Why This Design Is Optimal:
 *    Enforces the zero-Supabase-SDK frontend boundary in one place while
 *    shielding feature API modules from repetitive header construction, JSON
 *    parsing, and 401 session-expiration handling.
 * 3. Invariants & Trade-offs:
 *    Reads the JWT from localStorage under `stagepass_token`; never leaks
 *    internal server diagnostics when network failures occur.
 */
import type { ApiErrorDetail, ApiErrorResponse, ApiSuccessResponse } from '../types/api.types';

const TOKEN_STORAGE_KEY = 'stagepass_token';
const USER_STORAGE_KEY = 'stagepass_user';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: readonly ApiErrorDetail[];

  constructor(
    status: number,
    code: string,
    message: string,
    details?: readonly ApiErrorDetail[],
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredSession(token: string, userJson: string): void {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.setItem(USER_STORAGE_KEY, userJson);
}

export function clearStoredSession(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
}

export function getStoredUserJson(): string | null {
  try {
    return localStorage.getItem(USER_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined;
  return configured && configured.trim().length > 0 ? configured.replace(/\/+$/, '') : '/api';
}

export interface RequestOptions {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  readonly body?: unknown;
  readonly skipAuth?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (!options.skipAuth) {
    const token = getStoredToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the server. Please verify the API is running and try again.',
    );
  }

  let parsedBody: unknown = null;
  try {
    parsedBody = await response.json();
  } catch {
    parsedBody = null;
  }

  if (!response.ok) {
    if (response.status === 401 && !options.skipAuth && unauthorizedHandler) {
      unauthorizedHandler();
    }

    const errorPayload = parsedBody as Partial<ApiErrorResponse> | null;
    const errObj = errorPayload?.error;
    const fallbackMessage =
      response.status >= 500
        ? `Server error (${response.status}). Please ensure the backend API is running and try again.`
        : `Request failed with status ${response.status}`;

    throw new ApiClientError(
      response.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? fallbackMessage,
      errObj?.details,
    );
  }

  if (!parsedBody || typeof parsedBody !== 'object' || !('data' in parsedBody)) {
    throw new ApiClientError(
      response.status,
      'INVALID_RESPONSE',
      'Received an unexpected non-JSON response from the server.',
    );
  }

  const successPayload = parsedBody as ApiSuccessResponse<T>;
  return successPayload.data;
}
