# Testing Strategy & TDD Verification Plan

## 1. Strict Red -> Green -> Refactor Workflow

Every backend module (`auth`, `events`, `bookings`) is developed strictly test-first with granular Git commits narrating the progression:
1. **RED (`test(<scope>): ...`):** Author failing unit and integration specs asserting expected contracts, domain invariants, and error codes. Run `vitest` and verify failure for the expected assertion/missing-module reason before writing implementation code.
2. **GREEN (`feat(<scope>): ...`):** Write the minimal, clean production implementation satisfying strict TypeScript and all unit + real-PostgreSQL integration specs. Run `vitest` and verify 100% pass.
3. **REFACTOR (`refactor(<scope>): ...`):** Remove duplication, sharpen naming or helper abstractions without changing behavior, and re-verify the full suite passes.

---

## 2. Test Pyramid & Database Isolation

| Tier | Location | Execution Target | Purpose |
| :--- | :--- | :--- | :--- |
| **Backend Unit Tests** | `backend/tests/unit/*.test.ts` | Pure TypeScript services with injected in-memory repository doubles | Verify domain rules, error codes, role defaults, price math, and date/range checks in milliseconds without DB latency. |
| **Backend Integration Tests** | `backend/tests/integration/*.api.test.ts` | Supertest -> Express `createApp()` -> Real Supabase PostgreSQL `?schema=test` | Verify full HTTP pipeline: Zod validation, JWT auth (`401`), RBAC (`403`), Prisma `Decimal` serialization, SQL filters, and constraint handling (`409`). |
| **Concurrency Race Suite** | `backend/tests/integration/booking-concurrency.test.ts` | Parallel `Promise.all` Supertest requests -> Real Supabase PostgreSQL `?schema=test` | Prove zero overselling and single-winner double-cancel under real `SELECT ... FOR UPDATE` contention. |
| **Frontend Component Tests** | `frontend/src/tests/*.test.tsx` | Vitest + React Testing Library + JSDOM | Verify disabled Book buttons (sold out & started events), whole-number ticket validation, Cancel button eligibility, and Admin route protection. |
| **E2E Browser Verification** | Antigravity Browser Verification | Running Vite SPA + Express API + Supabase PostgreSQL | Visually verify desktop & mobile layouts, complete Auth -> Search -> Book -> Cancel -> Admin CRUD flows, and capture `docs/screenshots/`. |

### Why Real PostgreSQL (`?schema=test`) Instead of In-Memory Mocks?
In-memory mocks and SQLite cannot faithfully emulate PostgreSQL's `SELECT ... FOR UPDATE` row locking, `NUMERIC(10,2)` fixed-point semantics, `TIMESTAMPTZ` comparisons, or `P2002` unique constraint behavior. Running integration suites against an isolated `?schema=test` schema provides 100% engine fidelity while keeping `public` dev/seed records untouched.

---

## 3. Domain & Edge-Case Verification Matrix

### Auth (`auth.service.test.ts`, `auth.api.test.ts`)
- Register new user (`201`), email normalized lowercase, `passwordHash` omitted from response, JWT verifiable.
- Duplicate email rejected (`409`).
- Role escalation attempt (`{ role: "ADMIN" }` in register body) blocked (`user.role === "USER"`).
- Login succeeds (`200`), wrong password or unknown email returns identical `401` (`Invalid email or password`).
- Protected endpoints without/invalid/expired token return `401`; non-admin on admin routes returns `403`.

### Events (`event.service.test.ts`, `events.api.test.ts`)
- Admin creates event (`201`); duplicate `eventCode` (including case/whitespace variations) rejected (`409`).
- Standard user attempting create/update/delete/add-seats rejected (`403`).
- `GET /api/events` excludes past events (`dateTime <= NOW()`) and sorts ascending by `dateTime`.
- `GET /api/events/search` filters by `name`, `venue`, `category`, `startDate`/`endDate`, `minPrice`/`maxPrice`, and combinations; rejects `minPrice > maxPrice` or `startDate > endDate` with `400`.
- `PUT /api/events/:id` allows keeping own `eventCode` (`200`), rejects colliding with another event's code (`409`), returns `404` when missing.
- `DELETE /api/events/:id` removes event (`200`) and returns `404` when missing.

### Bookings, Seats & Concurrency (`booking.service.test.ts`, `bookings.api.test.ts`, `booking-concurrency.test.ts`)
- Valid booking decrements `seatsAvailable`, creates `CONFIRMED` booking, snapshots `unitPrice` & computes exact `totalPrice` (verified immutable even after admin updates `ticketPrice`).
- Rejects `0`, `-3`, `1.5`, non-numeric, or missing `tickets` with `400` without altering seats.
- Rejects past/started event booking (`409`) and `tickets > seatsAvailable` (`409`) without altering seats.
- `POST /api/events/:id/add-seats` atomically increments seats (`200`), rejects non-admin (`403`) and invalid counts (`400`).
- `GET /api/bookings/me` enforces strict user isolation (newest first, with event details).
- `POST /api/bookings/:id/cancel` rejects non-owner (`403`, even when caller is `ADMIN`), already-cancelled (`409`), started event (`409`), missing (`404`); restores seats atomically on valid cancel (`200`).
- **Concurrency Race 1 (Oversell Prevention):** Event with `3` seats available receives `10` simultaneous `POST /book` requests for `1` ticket each via `Promise.all` -> exactly `3` return `201`, `7` return `409`, final `seatsAvailable === 0`.
- **Concurrency Race 2 (Batch Contention):** Event with `5` seats receives simultaneous requests for `3` tickets each -> at most `1` succeeds (`201`), remaining fail (`409`), final `seatsAvailable === 2`.
- **Concurrency Race 3 (Double-Cancel Prevention):** Confirmed booking for `2` tickets on an event with `10` seats receives `5` simultaneous `POST /cancel` requests via `Promise.all` -> exactly `1` returns `200`, `4` return `409`, final `seatsAvailable === 12` (restored exactly once).
