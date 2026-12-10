# ADR 002: Supabase Managed PostgreSQL, Defense-in-Depth RLS, Atomic Locking & Cascade Strategy

- **Status:** Accepted
- **Date:** 2026-12-10
- **Context:** Persistence, Monetary Precision, Concurrency, Event Deletion, and Security Hardening

---

## Context

An event ticketing backend faces four classic database failure modes:
1. **Race Conditions / Overselling:** Two concurrent requests reading `seatsAvailable = 2` simultaneously both see enough seats and decrement to `-1` or oversell inventory. Similarly, concurrent `cancel` calls on the same booking could restore seats twice.
2. **Floating-Point Drift:** JavaScript `number` (`IEEE-754`) accumulates rounding errors on currency multiplication (`19.99 * 3 = 59.97000000000001`).
3. **Supabase PostgREST Exposure:** Tables created in Supabase's `public` schema can be reachable through the auto-generated PostgREST Data API if `anon`/`authenticated` roles hold grants and RLS is disabled.
4. **Event Deletion vs. Booking Foreign Keys:** Deleting an event with existing bookings fails with a foreign key violation (`P2003`) unless an explicit deletion policy is chosen and indexed.

## Decision

1. **Managed PostgreSQL via Prisma (Zero BaaS Lock-In):**
   - Connect Express to Supabase Managed PostgreSQL 17 using standard PostgreSQL URLs (`DATABASE_URL` via PgBouncer transaction pooler `:6543` for runtime, `DIRECT_URL` `:5432` for Prisma Migrate DDL).
   - Provide an optional `docker-compose.yml` PostgreSQL 17 container for offline reviewers.
2. **Exact Monetary Math (`DECIMAL(10, 2)`):**
   - Persist `ticket_price`, `unit_price`, and `total_price` as PostgreSQL `NUMERIC(10, 2)` mapped to `Prisma.Decimal`, enforcing database `CHECK` constraints (`>= 0`) and serializing prices as exact two-decimal strings.
3. **Pessimistic Row Locking & Canonical Lock Ordering:**
   - **Booking (`POST /api/events/:id/book`):** Inside `prisma.$transaction`, execute `SELECT ... FROM events WHERE id = $1::uuid FOR UPDATE` before validating `date_time > NOW()` and `seats_available >= tickets`, decrementing seats, and inserting the `bookings` row with snapshotted `unit_price` and `total_price`.
   - **Cancellation (`POST /api/bookings/:id/cancel`):** Inside `prisma.$transaction`, acquire locks in canonical **parent-before-child order (`events` -> `bookings`)** via `SELECT ... FOR UPDATE` to eliminate deadlocks with concurrent event updates/deletions, then validate ownership (`booking.user_id === currentUserId`), `status === 'CONFIRMED'`, and `event.date_time > NOW()` before marking `CANCELLED` and restoring `tickets`.
4. **Event Deletion Policy (`ON DELETE CASCADE` + Indexed FK):**
   - Configure `bookings.event_id` with `ON DELETE CASCADE` and an explicit index `bookings_event_id_idx` (`CREATE INDEX`).
   - *Why over `RESTRICT` (`409` block):* `DELETE /api/events/:id` is an administrative lifecycle operation expected to cleanly remove an event regardless of historical cancelled or test bookings without requiring manual child cleanup or failing with `P2003`. Indexing `event_id` prevents full table scans during cascade deletes. (In a future production audit iteration, soft-delete `deleted_at` could preserve financial ledgers.)
5. **Defense-in-Depth RLS Lockdown:**
   - Enable RLS (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) on every table in `public` with **zero permissive policies** for `anon`/`authenticated` and explicit `REVOKE ALL ... FROM anon, authenticated`.
   - Omit `FORCE ROW LEVEL SECURITY` so the backend's `postgres` connection role (`BYPASSRLS`) executes Prisma transactions cleanly without RLS overhead.
6. **Real PostgreSQL Test Isolation (`?schema=test`):**
   - Point `TEST_DATABASE_URL` at a dedicated `test` schema in PostgreSQL so integration and concurrency specs exercise true Postgres locks and constraints without touching `public` data.

## Consequences & Trade-offs

- **Pros:** Mathematically impossible to oversell seats or double-refund on cancel; zero PostgREST bypass vector; exact penny accuracy; fast `ON DELETE CASCADE` via indexed FK.
- **Trade-offs:** Pessimistic row locking serializes competing bookings for the same hot event row (sub-millisecond lock hold time), trading a small amount of per-event write parallelism for absolute inventory correctness—the standard industry trade-off for finite seat inventory.
