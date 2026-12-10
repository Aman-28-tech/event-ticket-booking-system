/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Unit-tests `createRateLimitMiddleware` sliding-window enforcement, header
 *    emission, per-IP isolation, deterministic clock expiry, and bounded key
 *    table eviction without binding Express TCP sockets.
 * 2. Why This Design Is Optimal:
 *    Injecting a deterministic `now` provider exercises window boundaries and
 *    eviction behavior in sub-millisecond unit tests with zero timer flakiness.
 * 3. Invariants & Trade-offs:
 *    Verifies `TooManyRequestsError` (429 / `RATE_LIMITED`) and bounded
 *    `maxTrackedKeys` memory safety under key-flooding scenarios.
 */
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { TooManyRequestsError } from '../../src/shared/errors/app-error';
import { ErrorCodes } from '../../src/shared/errors/error-codes';
import { createRateLimitMiddleware } from '../../src/shared/middleware/rate-limit.middleware';

function createMockReq(ip: string): Request {
  return {
    ip,
    socket: { remoteAddress: ip },
  } as unknown as Request;
}

function createMockRes() {
  const headers = new Map<string, string>();
  const res = {
    setHeader: vi.fn((key: string, value: string | number) => {
      headers.set(key, String(value));
    }),
  } as unknown as Response;
  return { res, headers };
}

describe('createRateLimitMiddleware (Unit)', () => {
  it('permits requests up to maxRequests and emits standard rate-limit headers', () => {
    let clockMs = 1_700_000_000_000;
    const middleware = createRateLimitMiddleware({
      maxRequests: 3,
      windowMs: 60_000,
      now: () => clockMs,
    });

    for (const expectedRemaining of ['2', '1', '0']) {
      const { res, headers } = createMockRes();
      const next = vi.fn();
      middleware(createMockReq('203.0.113.10'), res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(next).toHaveBeenCalledWith();
      expect(headers.get('X-RateLimit-Limit')).toBe('3');
      expect(headers.get('X-RateLimit-Remaining')).toBe(expectedRemaining);
      expect(headers.get('X-RateLimit-Reset')).toBe('60');
    }

    const blocked = createMockRes();
    const blockedNext = vi.fn();
    clockMs += 5_000;
    middleware(createMockReq('203.0.113.10'), blocked.res, blockedNext);

    expect(blockedNext).toHaveBeenCalledTimes(1);
    const err = blockedNext.mock.calls[0]?.[0];
    expect(err).toBeInstanceOf(TooManyRequestsError);
    expect(err).toMatchObject({
      statusCode: 429,
      code: ErrorCodes.RATE_LIMITED,
    });
    expect(blocked.headers.get('X-RateLimit-Remaining')).toBe('0');
    expect(blocked.headers.get('Retry-After')).toBe('55');
  });

  it('isolates rate-limit buckets across client IPs and resets cleanly after windowMs', () => {
    let clockMs = 1_700_000_000_000;
    const middleware = createRateLimitMiddleware({
      maxRequests: 1,
      windowMs: 30_000,
      now: () => clockMs,
    });

    const firstNext = vi.fn();
    middleware(createMockReq('198.51.100.1'), createMockRes().res, firstNext);
    expect(firstNext).toHaveBeenCalledWith();

    const blockedNext = vi.fn();
    middleware(createMockReq('198.51.100.1'), createMockRes().res, blockedNext);
    expect(blockedNext.mock.calls[0]?.[0]).toBeInstanceOf(TooManyRequestsError);

    const otherIpNext = vi.fn();
    middleware(createMockReq('198.51.100.2'), createMockRes().res, otherIpNext);
    expect(otherIpNext).toHaveBeenCalledWith();

    clockMs += 30_001;
    const resetNext = vi.fn();
    middleware(createMockReq('198.51.100.1'), createMockRes().res, resetNext);
    expect(resetNext).toHaveBeenCalledWith();
  });

  it('evicts the oldest key when maxTrackedKeys capacity is reached to keep memory bounded', () => {
    let clockMs = 1_700_000_000_000;
    const middleware = createRateLimitMiddleware({
      maxRequests: 1,
      windowMs: 60_000,
      maxTrackedKeys: 2,
      now: () => clockMs,
    });

    middleware(createMockReq('10.0.0.1'), createMockRes().res, vi.fn());
    clockMs += 10;
    middleware(createMockReq('10.0.0.2'), createMockRes().res, vi.fn());
    clockMs += 10;
    middleware(createMockReq('10.0.0.3'), createMockRes().res, vi.fn());

    // 10.0.0.1 was evicted when 10.0.0.3 inserted, so a new request from 10.0.0.1 starts fresh
    const postEvictionNext = vi.fn();
    middleware(createMockReq('10.0.0.1'), createMockRes().res, postEvictionNext);
    expect(postEvictionNext).toHaveBeenCalledWith();
  });
});
