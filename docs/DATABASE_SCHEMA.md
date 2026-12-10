# Database Schema & Security Design — Supabase PostgreSQL 17

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : "places"
    EVENTS ||--o{ BOOKINGS : "receives"

    USERS {
        uuid id PK
        text name
        text email UK "Normalized lowercase"
        text password_hash
        role role "USER | ADMIN (default USER)"
        timestamptz created_at
        timestamptz updated_at
    }

    EVENTS {
        uuid id PK
        text event_code UK "Normalized uppercase"
        text name
        text venue
        text category
        timestamptz date_time "UTC"
        numeric ticket_price "DECIMAL(10,2) >= 0"
        integer seats_available "INT >= 0"
        timestamptz created_at
        timestamptz updated_at
    }

    BOOKINGS {
        uuid id PK
        uuid user_id FK "Indexed"
        uuid event_id FK "Indexed, ON DELETE CASCADE"
        integer tickets "INT >= 1"
        numeric unit_price "DECIMAL(10,2) snapshot"
        numeric total_price "DECIMAL(10,2) = unit_price * tickets"
        booking_status status "CONFIRMED | CANCELLED"
        timestamptz booked_at
        timestamptz cancelled_at "Nullable"
    }
```

---

## 2. Table Definitions & Constraints

All database identifiers use lowercase `snake_case` (mapped to TypeScript `camelCase` via Prisma `@map` and `@@map`) to guarantee tool portability and avoid quoted-identifier bugs.

### 2.1 `users`
- `id` `uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `name` `text NOT NULL`
- `email` `text NOT NULL UNIQUE` (normalized lowercase at service boundary)
- `password_hash` `text NOT NULL`
- `role` `role NOT NULL DEFAULT 'USER'` (`enum ('USER', 'ADMIN')`)
- `created_at` `timestamptz NOT NULL DEFAULT now()`
- `updated_at` `timestamptz NOT NULL`

### 2.2 `events`
- `id` `uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `event_code` `text NOT NULL UNIQUE` (normalized trimmed uppercase)
- `name` `text NOT NULL`
- `venue` `text NOT NULL`
- `category` `text NOT NULL`
- `date_time` `timestamptz NOT NULL`
- `ticket_price` `numeric(10,2) NOT NULL` + `CHECK (ticket_price >= 0)`
- `seats_available` `integer NOT NULL` + `CHECK (seats_available >= 0)`
- `created_at` `timestamptz NOT NULL DEFAULT now()`
- `updated_at` `timestamptz NOT NULL`

### 2.3 `bookings`
- `id` `uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `user_id` `uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE`
- `event_id` `uuid NOT NULL REFERENCES events(id) ON DELETE CASCADE`
- `tickets` `integer NOT NULL` + `CHECK (tickets >= 1)`
- `unit_price` `numeric(10,2) NOT NULL` + `CHECK (unit_price >= 0)`
- `total_price` `numeric(10,2) NOT NULL` + `CHECK (total_price >= 0)`
- `status` `booking_status NOT NULL DEFAULT 'CONFIRMED'` (`enum ('CONFIRMED', 'CANCELLED')`)
- `booked_at` `timestamptz NOT NULL DEFAULT now()`
- `cancelled_at` `timestamptz NULL`

### Why `CHECK` Constraints Alongside Zod Validation?
Application-level validation prevents bad HTTP inputs, while database `CHECK` constraints (`seats_available >= 0`, `tickets >= 1`, `ticket_price >= 0`) enforce mathematical invariants at the storage engine level—serving as a hard safety net against bugs or direct SQL mutations.

---

## 3. Indexing Strategy

Following PostgreSQL best practices (specifically indexing foreign keys and search/sort predicates):

| Index | Table | Columns | Purpose |
| :--- | :--- | :--- | :--- |
| `users_email_key` | `users` | `(email)` UNIQUE | Login lookup & duplicate email enforcement (`P2002`). |
| `events_event_code_key` | `events` | `(event_code)` UNIQUE | Event code uniqueness on create/update (`P2002`). |
| `events_date_time_idx` | `events` | `(date_time)` | `GET /api/events` (`date_time > NOW() ORDER BY date_time ASC`) and date-range search. |
| `events_category_date_time_idx` | `events` | `(category, date_time)` | Filtered category + chronological sort queries. |
| `events_ticket_price_idx` | `events` | `(ticket_price)` | `minPrice` / `maxPrice` range predicates. |
| `bookings_user_id_booked_at_idx` | `bookings` | `(user_id, booked_at DESC)` | `GET /api/bookings/me` index scan + FK index on `user_id`. |
| `bookings_event_id_idx` | `bookings` | `(event_id)` | Mandatory FK index accelerating JOINs and `ON DELETE CASCADE` without table scans. |

---

## 4. Defense-in-Depth Row Level Security (RLS)

Supabase automatically exposes tables in `public` over PostgREST when `anon` or `authenticated` roles have grants. Because all authentication, JWT issuance, and RBAC live inside our Express backend:

1. **Enable RLS on every `public` table** (`users`, `events`, `bookings`, `_prisma_migrations`) via `backend/prisma/rls-lockdown.sql`.
2. **Define zero permissive policies** for `anon` and `authenticated` (default-deny).
3. **Revoke table privileges** from `anon` and `authenticated` (`REVOKE ALL ON TABLE ... FROM anon, authenticated`) as secondary defense.
4. **Do NOT apply `FORCE ROW LEVEL SECURITY`**, allowing the backend's privileged `postgres` connection role (`BYPASSRLS`) to execute Prisma queries and row-locked transactions directly.
5. Verify post-migration via Supabase MCP **Security Advisors** and **Performance Advisors** (`get_advisors` / `get_issues`).

---

## 5. Connection Pooling & Isolated `test` Schema

- **Runtime (`DATABASE_URL`):** Connects through Supabase's PgBouncer Transaction Pooler (`port 6543`, `?pgbouncer=true&sslmode=require`) to multiplex many concurrent Express requests onto bounded backend Postgres connections without prepared-statement collisions.
- **Migrations (`DIRECT_URL`):** Connects on port `5432` directly (session-capable) for Prisma Migrate DDL and advisory locking.
- **Test Isolation (`TEST_DATABASE_URL`):** Targets `?schema=test` inside the same Supabase PostgreSQL 17 cluster (or local Docker Postgres fallback). Integration and concurrency tests migrate/push into `test`, run real `SELECT ... FOR UPDATE` ACID transactions, and `TRUNCATE ... RESTART IDENTITY CASCADE` between tests—never touching `public` development or seeded data.
