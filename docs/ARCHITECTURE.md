# System Architecture — Event Ticket Booking System

## 1. Executive Summary & Architectural Goals

The Event Ticket Booking System is a full-stack web application built to uphold strict transactional correctness, clean separation of concerns, and defense-in-depth security. The system manages user authentication, event catalog administration, multi-criteria event discovery, atomic seat reservations, and owner-scoped booking cancellations.

Key non-functional guarantees:
- **Zero Overselling Under Contention:** Seat inventory checks and decrements execute inside serializable-safe row-level locks (`SELECT ... FOR UPDATE`) within PostgreSQL ACID transactions.
- **Exact Monetary Precision:** Ticket prices, snapshotted unit prices, and booking totals use fixed-point `DECIMAL(10, 2)` (`Prisma.Decimal`), eliminating IEEE-754 floating-point drift.
- **Zero Frontend BaaS Bypass:** The React SPA communicates exclusively with our Express REST API (`/api/*`). Supabase is used strictly as managed PostgreSQL 17 infrastructure and locked down via Row Level Security (RLS) so PostgREST cannot bypass backend authorization.
- **Strict One-Way Dependency Flow:** Every backend domain follows `routes -> controller -> service -> repository -> Prisma/PostgreSQL`.

---

## 2. System Context

```mermaid
flowchart LR
    User["User / Admin Browser"] -->|"HTTPS / JSON + Bearer JWT"| SPA["React 18 + TypeScript + Tailwind SPA"]
    SPA -->|"REST /api/* (No direct Supabase SDK)"| API["Node.js + Express + TypeScript API"]
    API -->|"Prisma ORM (Transaction Pooler :6543)"| PG["Supabase Managed PostgreSQL 17"]
    API -.->|"Prisma Migrate DDL (Direct :5432)"| PG
    PostgREST["Supabase Auto-Exposed Data API (anon/authenticated)"] -.->|"Blocked by RLS Lockdown (Zero Policies)"| PG
```

---

## 3. Clean Architecture & Layer Boundaries

### Strict Dependency Rule

Dependencies point strictly inward/downward:

`routes -> controller -> service -> repository -> Prisma / Supabase PostgreSQL`

| Layer | Responsibility | Deliberate Exclusions |
| :--- | :--- | :--- |
| **Routes** (`*.routes.ts`) | Mount Express endpoints, bind `auth`, `requireRole`, and `validate` middlewares, and delegate to controller methods. | Zero business rules, zero Prisma calls, zero response formatting logic. |
| **Validation** (`*.schema.ts`) | Declarative Zod schemas validating params, query ranges, and request bodies at the HTTP boundary. | No database lookups or stateful side effects. |
| **Controller** (`*.controller.ts`) | HTTP transport adapter: extract validated `req` fields and `req.user`, invoke service methods, serialize via `ApiResponse`. | NEVER imports `PrismaClient`, NEVER calculates totals or enforces seat/cancellation domain invariants. |
| **Service** (`*.service.ts`) | Pure domain orchestration: password hashing, JWT issuance, unique code normalization, range invariants, booking/cancellation eligibility. Depend solely on repository TypeScript interfaces. | NEVER imports Express `Request`/`Response` or raw SQL; directly unit-testable with in-memory repository doubles. |
| **Repository** (`*.repository.ts`) | Owns all Prisma queries, parameterized filters, explicit SQL row locking (`SELECT ... FOR UPDATE`), and `prisma.$transaction` boundaries. | Contains no HTTP concepts (`statusCode`, headers) or JWT/bcrypt mechanics. |

### Shared Cross-Cutting Primitives

- **`config/env.ts`:** Parses and validates `process.env` with Zod at process startup. Fails fast with descriptive diagnostics before binding the HTTP port.
- **`config/logger.ts`:** Structured JSON logger (`pino`) redacting sensitive fields (`password`, `passwordHash`, `authorization`, `JWT_SECRET`).
- **`shared/http/request-id.ts`:** Attaches or preserves `X-Request-Id` on every request/response and binds a request-scoped child logger.
- **`shared/middleware/error-handler.middleware.ts`:** Converts `AppError` subclasses, Zod validation errors, JWT failures, and Prisma driver codes (`P2002` unique violation, `P2025` record not found) into safe JSON error envelopes without stack-trace leakage in production.

---

## 4. Request Lifecycle

```mermaid
sequenceDiagram
    participant C as Client (React SPA)
    participant M as Middlewares (RequestId, Helmet, CORS, Auth, RBAC, Zod)
    participant Ctrl as Controller
    participant Svc as Domain Service
    participant Repo as Repository (Prisma)
    participant DB as Supabase PostgreSQL 17

    C->>M: POST /api/events/:id/book + Bearer JWT + { tickets: 2 }
    M->>M: Verify JWT -> bind req.user; Validate UUID param & positive int body
    M->>Ctrl: Forward validated DTO + req.user
    Ctrl->>Svc: bookTickets({ userId, eventId, tickets })
    Svc->>Repo: executeBookingTransaction(userId, eventId, tickets)
    Repo->>DB: BEGIN; SELECT * FROM events WHERE id = $1 FOR UPDATE;
    DB-->>Repo: Locked Event row (seats_available, ticket_price, date_time)
    Repo->>Repo: Check date_time > NOW() & seats_available >= tickets
    Repo->>DB: UPDATE events SET seats_available = seats_available - 2; INSERT INTO bookings (...); COMMIT;
    DB-->>Repo: Persisted Booking + Updated Event
    Repo-->>Svc: Domain Booking record
    Svc-->>Ctrl: BookingDTO
    Ctrl-->>C: 201 Created + standardized ApiResponse envelope
```

---

## 5. Concurrency & Deadlock Prevention Design

### Atomic Ticket Booking (`POST /api/events/:id/book`)
1. Executes inside `prisma.$transaction(async (tx) => { ... })`.
2. Immediately acquires a pessimistic row lock via `SELECT id, date_time, ticket_price, seats_available FROM events WHERE id = $1::uuid FOR UPDATE`.
3. Concurrent transactions requesting seats for the same `event_id` block briefly at the row lock until the active transaction commits or rolls back, reading the strictly committed `seats_available`.
4. Validates `date_time > NOW()` and `seats_available >= tickets` against the locked snapshot.
5. Atomically decrements `seats_available` and inserts `bookings` with immutable `unit_price` and `total_price = unit_price * tickets` computed via `Prisma.Decimal`.

### Atomic Booking Cancellation (`POST /api/bookings/:id/cancel`)
1. Executes inside `prisma.$transaction`.
2. Prevents lock-order inversion deadlocks against event updates/deletions by enforcing **canonical parent-before-child lock ordering** (`events` before `bookings`):
   - Reads the immutable `event_id` for `booking_id` first, then locks `events WHERE id = $eventId::uuid FOR UPDATE`, followed by `bookings WHERE id = $bookingId::uuid FOR UPDATE`.
3. Enforces inside the locked critical section:
   - Existence (`404` if missing)
   - Strict owner check: `booking.userId === currentUserId` (`403` even for `ADMIN`)
   - Idempotency guard: `booking.status === 'CONFIRMED'` (`409` on double-cancel race)
   - Event timing: `event.dateTime > NOW()` (`409` if started)
4. Atomically sets `status = 'CANCELLED'`, `cancelled_at = NOW()`, and increments `events.seats_available` by `booking.tickets`.

### Atomic Seat Addition (`POST /api/events/:id/add-seats`)
Executes an atomic SQL increment (`seats_available = seats_available + seats`) inside a transaction with row existence validation (`404` if missing).

---

## 6. Supabase Defense-in-Depth Boundary

1. **Managed PostgreSQL Connection Topology:**
   - Runtime queries use `DATABASE_URL` via Supabase's PgBouncer Transaction Pooler (`port 6543`, `?pgbouncer=true&sslmode=require`).
   - Schema migrations (`prisma migrate deploy` / `db push`) use `DIRECT_URL` (`port 5432`, `?sslmode=require`) to support DDL advisory locks.
2. **PostgREST Lockdown via Row Level Security (RLS):**
   - Every table in `public` (`users`, `events`, `bookings`, `_prisma_migrations`) has `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` enabled with **zero** permissive policies for `anon` or `authenticated`, plus explicit privilege revocation (`REVOKE ALL ON ... FROM anon, authenticated`).
   - Even if a Supabase URL or publishable/anon key were ever discovered, PostgREST returns empty sets or permission denied, forcing 100% of reads and writes through Express JWT + RBAC + Zod validation.
   - `FORCE ROW LEVEL SECURITY` is intentionally omitted so the backend database connection (`postgres` role) executes Prisma transactions cleanly without artificial session-variable overhead.

---

## 7. Operational Resilience & Graceful Shutdown

- `GET /api/health` runs a lightweight `SELECT 1` database connectivity check for container/orchestrator readiness probes.
- `server.ts` traps `SIGTERM` and `SIGINT`, stops accepting new HTTP connections, drains active requests, calls `prisma.$disconnect()`, and exits cleanly with code `0`.
