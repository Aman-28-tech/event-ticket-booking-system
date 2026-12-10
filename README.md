# StagePass — Event Ticket Booking System

> Production-grade, strictly test-driven (TDD) **Event Ticket Booking System** engineered with **Node.js, TypeScript, Express, Prisma ORM, Supabase Managed PostgreSQL 17**, and **React + Tailwind CSS**.

[![CI](https://github.com/Aman-28-tech/event-ticket-booking-system/actions/workflows/ci.yml/badge.svg)](https://github.com/Aman-28-tech/event-ticket-booking-system/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict%20mode-3178C6)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17%20(Supabase)-336791)
![Tests](https://img.shields.io/badge/Tests-52%20Passing%20(41%20Backend%20%2B%2011%20Frontend)-16a34a)

---

## Executive Engineering Summary

StagePass is built to uphold strict transactional correctness, one-way dependency boundaries, and defense-in-depth security across every layer:

- **Strict One-Way Clean Architecture:** Every backend domain (`auth`, `events`, `bookings`) enforces `routes -> controller -> service -> repository -> Prisma / Supabase PostgreSQL`. Controllers contain zero Prisma imports or domain logic; services depend solely on repository interfaces (`IAuthRepository`, `IEventRepository`, `IBookingRepository`) for deterministic sub-second unit tests.
- **Zero Overselling & Deadlock-Free Concurrency:** Ticket reservations run inside PostgreSQL ACID transactions locking the target event row (`SELECT ... FOR UPDATE`). Cancellations acquire locks in **canonical parent-before-child order (`events -> bookings`)** to eliminate lock-inversion deadlocks with concurrent event edits/deletes while blocking double-cancellation races (`409 Conflict`).
- **Exact Monetary Precision:** All monetary columns (`ticket_price`, `unit_price`, `total_price`) persist as PostgreSQL `DECIMAL(10, 2)` via `Prisma.Decimal` and serialize as fixed two-decimal strings (`"89.97"`), with unit/total prices snapshotted immutably at booking time.
- **Supabase Defense-in-Depth Boundary:** The React SPA communicates **exclusively** with `/api/*` (zero `@supabase/*` SDK imports, enforced via ESLint `no-restricted-imports`). All `public` and `test` tables enforce Row Level Security (`ENABLE ROW LEVEL SECURITY`) with zero permissive PostgREST policies and revoked `anon`/`authenticated` grants.
- **Real PostgreSQL TDD Isolation:** Integration and parallel `Promise.all` race-condition suites execute against an isolated PostgreSQL `?schema=test` schema (`TEST_DATABASE_URL`) rather than in-memory mocks.

```mermaid
flowchart LR
    Client["React 18 + Tailwind SPA"] -->|"JSON + Bearer JWT (/api/*)"| API["Express + Zod + RBAC API"]
    API -->|"Prisma ORM (PgBouncer :6543)"| PG["Supabase PostgreSQL 17 (public / test)"]
    PostgREST["Supabase PostgREST (anon / authenticated)"] -.->|"Blocked: RLS Enabled + Zero Policies"| PG
```

### Architecture & Design Documentation
- [Project Structure Contract (STRUCTURE.md)](./STRUCTURE.md)
- [System Architecture & Concurrency Design](./docs/ARCHITECTURE.md)
- [REST API Contract (11 Domain Endpoints + Health Probe)](./docs/API_CONTRACT.md)
- [Database Schema, Indexes & RLS Lockdown](./docs/DATABASE_SCHEMA.md)
- [Testing Strategy & Concurrency Matrix](./docs/TESTING_STRATEGY.md)
- **Architecture Decision Records (ADRs):**
  - [ADR 001 — Vertically Sliced Clean Architecture](./docs/adr/001-layered-clean-architecture.md)
  - [ADR 002 — Supabase PostgreSQL, RLS Lockdown & Atomic Row Locking](./docs/adr/002-supabase-postgres-rls-and-atomic-locking.md)
  - [ADR 003 — Backend-Owned JWT & RBAC Authentication](./docs/adr/003-backend-jwt-rbac-authentication.md)

---

## Tech Stack

| Layer | Technologies & Guardrails |
| :--- | :--- |
| **Backend API** | Node.js 22+, TypeScript (`strict`, `noUncheckedIndexedAccess`, `noImplicitReturns`), Express 4, Zod, Pino (`X-Request-Id` + secret redaction), Helmet, CORS |
| **Auth & Security** | `bcryptjs` (constant-time dummy compare on missing emails), `jsonwebtoken` (HS256), `requireRole('ADMIN')` RBAC + owner-only booking cancellation |
| **Persistence** | Prisma ORM (`6.19.3`), Supabase Managed PostgreSQL 17 (PgBouncer `:6543` runtime + `:5432` migrations), DB `CHECK` constraints, optional local Docker fallback |
| **Frontend SPA** | React 18, TypeScript, Vite, Tailwind CSS, React Router v6, Lucide Icons, zero direct BaaS imports |
| **Testing & CI** | Vitest, Supertest, React Testing Library, JSDOM, V8 Coverage, GitHub Actions CI (`postgres:17-alpine`) |

---

## Local Setup & Running Instructions

### Prerequisites
- **Node.js `>= 20`** and **npm**
- **Either** a Supabase PostgreSQL project **or** Docker Desktop (`docker compose`) for offline local PostgreSQL 17.

### 1. Environment Configuration
Copy [.env.example](./.env.example) to `.env` at the repository root and generate a strong JWT secret:

```bash
cp .env.example .env
openssl rand -base64 48
```

Configure `.env`:
- **Option A — Supabase Managed PostgreSQL:**
  - `DATABASE_URL`: Supabase Transaction Pooler URI (port `6543`, `?pgbouncer=true&sslmode=require&connect_timeout=15`)
  - `DIRECT_URL`: Supabase Session Pooler URI (port `5432`, `?sslmode=require&connect_timeout=15`)
  - `TEST_DATABASE_URL`: Same port `5432` URI with `?schema=test&sslmode=require&connect_timeout=15`
- **Option B — Offline Local Docker PostgreSQL Fallback:**
  ```bash
  docker compose up -d
  ```
  Then set in `.env`:
  ```env
  DATABASE_URL=postgresql://postgres:postgres@localhost:5432/event_booking?schema=public
  DIRECT_URL=postgresql://postgres:postgres@localhost:5432/event_booking?schema=public
  TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/event_booking?schema=test
  ```

### 2. Install Dependencies, Migrate & Seed Database

```bash
# Backend setup
cd backend
npm install
npx prisma generate

# Provision isolated `test` schema if absent
echo "CREATE SCHEMA IF NOT EXISTS test;" | npx prisma db execute --stdin --schema=prisma/schema.prisma

# Apply versioned migrations to `public` and isolated `test` schemas
npx prisma migrate deploy
DATABASE_URL="$TEST_DATABASE_URL" DIRECT_URL="$TEST_DATABASE_URL" npx prisma migrate deploy

# Seed demo accounts and upcoming events into `public`
npm run prisma:seed
```

```bash
# Frontend setup (from repository root)
cd frontend
npm install
```

*(For Supabase deployments, apply [backend/prisma/rls-lockdown.sql](./backend/prisma/rls-lockdown.sql) via the Supabase SQL Editor or MCP to enable Defense-in-Depth RLS across `public` and `test`.)*

### 3. Default Seeded Demo Credentials
`npm run prisma:seed` is idempotent (`upsert`) and configurable via `SEED_*` environment variables:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@eventbook.dev` | `AdminPass123!` |
| **Standard User** | `user@eventbook.dev` | `UserPass123!` |

### 4. Run Development Servers

```bash
# Terminal 1 — Express REST API (http://localhost:4000)
cd backend && npm run dev

# Terminal 2 — React + Vite SPA (http://localhost:5173, proxies /api -> :4000)
cd frontend && npm run dev
```

---

## Application Screenshots

| Login Screen | Upcoming Events Dashboard |
| :---: | :---: |
| ![Login Page](./docs/screenshots/01-login-page.png) | ![Events Dashboard](./docs/screenshots/02-events-dashboard.png) |

| Ticket Booking Modal (Live Subtotal) | My Bookings & Cancellation Flow |
| :---: | :---: |
| ![Book Tickets Modal](./docs/screenshots/03-book-tickets-modal.png) | ![My Bookings](./docs/screenshots/04-my-bookings.png) |

| Admin Event Management Portal | Responsive Mobile View (`390x844`) |
| :---: | :---: |
| ![Admin Portal](./docs/screenshots/05-admin-portal.png) | ![Mobile Events View](./docs/screenshots/06-mobile-events.png) |

---

## Test Report & Coverage Summary

All automated checks pass against **real Supabase PostgreSQL 17 (`?schema=test`)** for backend integration/concurrency suites, JSDOM for React component specs, and a `postgres:17-alpine` service container in GitHub Actions CI.

### Command Verification Matrix

| Workspace | Command | Result | Scope |
| :--- | :--- | :--- | :--- |
| `backend` | `npm run test:coverage` | **Passed (`41/41` tests, `7/7` files)** | Unit services (`13`) + Real PostgreSQL API & Concurrency suites (`28`) |
| `backend` | `npm run typecheck` | **Passed (`0` errors)** | Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `noImplicitReturns`) |
| `backend` | `npm run lint` | **Passed (`0` errors, `0` warnings)** | ESLint (`@typescript-eslint/no-explicit-any: error`, `no-console: error`) |
| `backend` | `npm run build` | **Passed** | `tsc` production emit to `dist/` |
| `frontend` | `npm test` | **Passed (`11/11` tests, `4/4` files)** | EventCard disabled states, BookTicketsModal math/validation, BookingCard cancel rules, AdminRoute guards |
| `frontend` | `npm run typecheck` | **Passed (`0` errors)** | Strict TypeScript across `src/` |
| `frontend` | `npm run lint` | **Passed (`0` errors, `0` warnings)** | ESLint + banned `@supabase/*` import enforcement |
| `frontend` | `npm run build` | **Passed (`886ms`)** | Production Vite bundle (`dist/assets/*.js` `218.58 kB`, CSS `25.95 kB`) |

### Backend V8 Coverage Breakdown (`npm run test:coverage`)

| Metric | Covered / Total | Percentage |
| :--- | :--- | :--- |
| **Statements** | `1123 / 1290` | **87.05%** |
| **Branches** | `219 / 264` | **82.95%** |
| **Functions** | `85 / 92` | **92.39%** |
| **Lines** | `1123 / 1290` | **87.05%** |

Core domain coverage highlights:
- `auth.service.ts`, `event.service.ts`, `booking.service.ts`: **100%** statements / functions / lines
- `booking.repository.ts` (`SELECT ... FOR UPDATE` transactions): **97.48%** statements / lines, **100%** functions
- `auth.controller.ts` / `event.controller.ts`: **100%** / **95.91%** statements / lines

---

## My AI Usage

### AI Tools Used
- **Antigravity (Google Gemini):** Primary architecture and TDD pair-programming assistant inside the IDE, integrated with the **Supabase MCP Plugin** (schema inspection, RLS auditing, security/performance advisors) and **Chrome Browser (`browse`) MCP** (live end-to-end verification and responsive screenshot capture).
- **Full Session Transcript:** Every raw prompt and assistant response from the development session is archived in [`prompts/prompt.md`](./prompts/prompt.md).

### How I Directed AI Across the Engineering Lifecycle
1. **Docs-First Architecture & ADRs (Phase 0):** Before writing a line of code, I established the repository contract ([STRUCTURE.md](./STRUCTURE.md)), 11-endpoint API specification ([API_CONTRACT.md](./docs/API_CONTRACT.md)), PostgreSQL schema design ([DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md)), and three ADRs—locking in the strict `routes -> controller -> service -> repository` boundary and zero frontend BaaS coupling.
2. **Infrastructure & Supabase Hardening (Phase 1):** Using the Supabase MCP, I verified the dedicated PostgreSQL 17 instance (`ap-northeast-1`), configured PgBouncer transaction pooling (`:6543`) alongside IPv4 session pooling (`:5432`) for migrations, applied [rls-lockdown.sql](./backend/prisma/rls-lockdown.sql) across `public` and `test` schemas, and verified zero critical findings via Supabase Security & Performance Advisors.
3. **Strict Red -> Green -> Refactor TDD (Phases 2–4):** Every backend domain module (`auth`, `events`, `bookings`) progressed through explicit failing test commits (`test(...)`), minimal green implementations (`feat(...)`), and focused cleanups (`refactor(...)`). Concurrency invariants were validated using parallel `Promise.all` HTTP storms against real PostgreSQL row locks (`SELECT ... FOR UPDATE`).
4. **Frontend Implementation & Live Chrome E2E Debugging (Phase 5):** Scaffolded the feature-sliced React + Tailwind SPA with RTL component specs, then exercised every user and admin workflow in live Chrome across desktop (`1440x900`) and mobile (`390x844`) viewports.

### Engineering Impact & Critical Human Reviews
- **Preventing Subtle Database & Pooler Traps:** Enforcing real PostgreSQL integration tests surfaced several production details early—adding `&connect_timeout=15` for cross-region pooler TLS handshakes, overriding both `DATABASE_URL` and `DIRECT_URL` when migrating `?schema=test`, sizing `$transaction` `maxWait`/`timeout` for contended `FOR UPDATE` queues, and deliberately omitting `FORCE ROW LEVEL SECURITY` so backend `BYPASSRLS` Prisma queries execute cleanly while `anon`/`authenticated` PostgREST access remains denied.
- **Deadlock-Free Lock Ordering:** Reviewing cancellation concurrency led to enforcing canonical parent-before-child row locking (`events` before `bookings`) inside `PrismaBookingRepository.cancelBookingTransaction`, eliminating lock-inversion deadlocks against concurrent event edits or deletions.
- **Catching Live UI Regressions Automated Tests Missed:** While all 11 JSDOM component specs passed, live Chrome browser testing caught a viewport overlap where bottom-right toast notifications temporarily obscured the bottom row's `Edit` button in the Admin table, plus an uninformative proxy `500` message when the backend port was offline. Repositioning toasts to `top-20 right-4` and adding explicit `5xx` diagnostics in `http-client.ts` resolved both immediately.
- **Strict Secret & Process Hygiene:** Kept `.env` out of version control, rotated initial credentials when needed, preserved strict TypeScript (`zero any`), and enforced zero `@supabase/*` imports in frontend ESLint rules.
