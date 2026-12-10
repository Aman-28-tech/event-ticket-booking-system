/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Unit-tests `apiRequest` transport error handling (5xx proxy failures,
 *    non-JSON 200 HTML guard, and 401 unauthorized session clearing).
 * 2. Why This Design Is Optimal:
 *    Stubbing `globalThis.fetch` isolates client transport edge cases without
 *    requiring a live Express server or Vite proxy.
 * 3. Invariants & Trade-offs:
 *    Guarantees non-JSON responses never throw raw `TypeError` inside callers.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  apiRequest,
  registerUnauthorizedHandler,
  setStoredSession,
} from '../shared/api/http-client';

describe('http-client apiRequest', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('surfaces actionable backend availability message on non-JSON 500 responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('Internal Proxy Error', { status: 500 }),
    );

    await expect(apiRequest('/events')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 500,
      code: 'REQUEST_FAILED',
      message: expect.stringContaining('ensure the backend API is running'),
    });
  });

  it('throws ApiClientError INVALID_RESPONSE when 200 OK returns HTML instead of JSON envelope', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<html><body>Not JSON</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      }),
    );

    await expect(apiRequest('/events')).rejects.toMatchObject({
      status: 200,
      code: 'INVALID_RESPONSE',
    });
  });

  it('invokes unauthorizedHandler on 401 responses for authenticated endpoints', async () => {
    const onUnauthorized = vi.fn();
    registerUnauthorizedHandler(onUnauthorized);
    setStoredSession('stale-jwt', '{}');

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Token expired' },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(apiRequest('/bookings/me')).rejects.toBeInstanceOf(ApiClientError);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
