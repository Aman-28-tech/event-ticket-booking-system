/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Enforces per-IP fixed-window request quotas on public authentication routes
 *    (`POST /api/auth/login` and `/api/auth/register`) and emits standard
 *    `X-RateLimit-*` / `Retry-After` headers before forwarding rejections.
 * 2. Why This Design Is Optimal:
 *    Zero-dependency O(1) bucket tracking (`{ count, resetAt }`) stops credential
 *    stuffing and bcrypt CPU exhaustion prior to password verification while
 *    bounding map size via oldest-key eviction to prevent heap growth under IP floods.
 * 3. Invariants & Trade-offs:
 *    In-memory counters are per Node process instance (sufficient for single-node
 *    deployments and isolated CI verification; multi-replica clusters should swap
 *    the backing store for Redis). Rejects via `TooManyRequestsError` (429).
 */
import type { NextFunction, Request, Response } from 'express';
import { TooManyRequestsError } from '../errors/app-error';

export interface RateLimitOptions {
  readonly maxRequests: number;
  readonly windowMs: number;
  readonly maxTrackedKeys?: number;
  readonly message?: string;
  readonly now?: () => number;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const DEFAULT_MAX_TRACKED_KEYS = 10_000;

function resolveClientKey(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function purgeExpiredEntries(buckets: Map<string, RateBucket>, nowMs: number): void {
  for (const [key, entry] of buckets.entries()) {
    if (nowMs >= entry.resetAt) {
      buckets.delete(key);
    }
  }
}

export function createRateLimitMiddleware(options: RateLimitOptions) {
  const maxRequests = Math.max(1, options.maxRequests);
  const windowMs = Math.max(1000, options.windowMs);
  const maxTrackedKeys = Math.max(1, options.maxTrackedKeys ?? DEFAULT_MAX_TRACKED_KEYS);
  const now = options.now ?? (() => Date.now());
  const buckets = new Map<string, RateBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const nowMs = now();
    const key = resolveClientKey(req);
    const existing = buckets.get(key);

    let bucket: RateBucket;
    if (!existing || nowMs >= existing.resetAt) {
      if (existing) {
        buckets.delete(key);
      } else if (buckets.size >= maxTrackedKeys) {
        purgeExpiredEntries(buckets, nowMs);
        while (buckets.size >= maxTrackedKeys) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey === undefined) {
            break;
          }
          buckets.delete(oldestKey);
        }
      }
      bucket = { count: 0, resetAt: nowMs + windowMs };
      buckets.set(key, bucket);
    } else {
      bucket = existing;
    }

    const resetSeconds = Math.max(1, Math.ceil((bucket.resetAt - nowMs) / 1000));
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));

    if (bucket.count >= maxRequests) {
      res.setHeader('X-RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(resetSeconds));
      next(new TooManyRequestsError(options.message));
      return;
    }

    bucket.count += 1;
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - bucket.count)));
    next();
  };
}
