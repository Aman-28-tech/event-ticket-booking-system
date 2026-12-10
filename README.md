# StagePass — Event Ticket Booking System

> Production-grade, strictly test-driven (TDD) **Event Ticket Booking System** engineered with **Node.js, TypeScript, Express, Prisma ORM, Supabase Managed PostgreSQL 17**, and **React + Tailwind CSS**.

[![CI](https://github.com/Aman-28-tech/event-ticket-booking-system/actions/workflows/ci.yml/badge.svg)](https://github.com/Aman-28-tech/event-ticket-booking-system/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict%20mode-3178C6)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17%20(Supabase)-336791)
![Tests](https://img.shields.io/badge/Tests-69%20Passing%20(45%20Backend%20%2B%2024%20Frontend)-16a34a)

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
| `backend` | `npm run test:coverage` | **Passed (`45/45` tests, `8/8` files)** | Unit services & rate-limit middleware (`16`) + Real PostgreSQL API & Concurrency suites (`29`) |
| `backend` | `npm run typecheck` | **Passed (`0` errors)** | Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `noImplicitReturns`) |
| `backend` | `npm run lint` | **Passed (`0` errors, `0` warnings)** | ESLint (`@typescript-eslint/no-explicit-any: error`, `no-console: error`) |
| `backend` | `npm run build` | **Passed** | `tsc` production emit to `dist/` |
| `frontend` | `npm test` | **Passed (`24/24` tests, `8/8` files)** | EventCard disabled states, BookTicketsModal math/validation, BookingCard cancel rules, EventFilters range/reset sync, AdminRoute guards, `http-client` errors, Login/Register 409 flows, MyBookings cancel modal, Admin delete/edit/category badge parity |
| `frontend` | `npm run typecheck` | **Passed (`0` errors)** | Strict TypeScript across `src/` |
| `frontend` | `npm run lint` | **Passed (`0` errors, `0` warnings)** | ESLint + banned `@supabase/*` import enforcement |
| `frontend` | `npm run build` | **Passed (`843ms`)** | Production Vite bundle (`dist/assets/*.js` `219.05 kB`, CSS `25.95 kB`) |

### Backend V8 Coverage Breakdown (`npm run test:coverage`)

| Metric | Covered / Total | Percentage |
| :--- | :--- | :--- |
| **Statements** | `1324 / 1496` | **88.50%** |
| **Branches** | `263 / 318` | **82.70%** |
| **Functions** | `99 / 106` | **93.39%** |
| **Lines** | `1324 / 1496` | **88.50%** |

Core domain coverage highlights:
- `auth.service.ts`, `event.service.ts`, `booking.service.ts`: **100%** statements / functions / lines
- `auth.schema.ts`, `booking.schema.ts`, `event.schema.ts`: **100%** / **100%** / **98.83%** statements / lines
- `booking.repository.ts` (`SELECT ... FOR UPDATE` transactions): **97.48%** statements / lines, **100%** functions
- `rate-limit.middleware.ts` (`429 RATE_LIMITED` guard): **92.72%** statements / lines, **100%** functions
- `auth.controller.ts` / `event.controller.ts`: **100%** / **95.91%** statements / lines

---

## My AI Usage

### AI Tools Used
- **Antigravity (Google Gemini):** Used inside the IDE as my pair-programming assistant, wired to the **Supabase MCP Plugin** (for inspecting tables, constraints, RLS policies, and Advisors) and the **Chrome Browser (`browse`) MCP** (for verifying the running UI and capturing screenshots).
- **Session Transcripts:** The raw, unedited Antigravity JSONL export is saved at [`prompts/antigravity-session.jsonl`](./prompts/antigravity-session.jsonl) (with only local paths, local IP, internal model IDs, and the rotated initial password redacted), alongside a readable turn-by-turn markdown copy in [`prompts/prompt.md`](./prompts/prompt.md).

### How I Used AI in This Project
1. **Planning & Specs First:** I started with a structured specification ([STRUCTURE.md](./STRUCTURE.md), [ARCHITECTURE.md](./docs/ARCHITECTURE.md), [API_CONTRACT.md](./docs/API_CONTRACT.md), and ADRs) so the generated code stayed modular (`routes -> controller -> service -> repository`) instead of turning into one large Express file.
2. **Backend TDD Cycles (`auth`, `events`, `bookings`):** For each backend module, I had Antigravity write failing unit and Supertest specs against an isolated `?schema=test` PostgreSQL schema first, confirm the failures, implement the module, and do small cleanup refactors. I used `SELECT ... FOR UPDATE` transactions and tested parallel `Promise.all` requests to confirm zero overselling and single-winner cancellation.
3. **Database & Security Hardening:** Working with live Supabase surfaced real operational details—like IPv6 direct hosts vs. IPv4 PgBouncer poolers (`:6543` and `:5432`), adding `&connect_timeout=15`, overriding `DIRECT_URL` when pushing migrations to `?schema=test`, pinning `HS256` in `jwt.verify`, matching cost-12 bcrypt on dummy login checks, adding bounded O(1) rate limiting (`429 RATE_LIMITED`) on `/api/auth/*` via Red-Green-Refactor, and enabling RLS without `FORCE ROW LEVEL SECURITY` so Prisma's backend connection still works while `anon`/`authenticated` PostgREST access is blocked.
4. **Frontend UI & Review Fixes:** I built the React + Tailwind SPA with Vitest/RTL tests, then tested the full flow in Chrome. Visual testing and code-review passes caught a bottom-right toast overlapping table action buttons, a missing `5xx` proxy error fallback, `EventFilters` inputs staying populated when clicking `"Show all upcoming events"` from an empty search, `AdminEventsPage` not re-sorting after editing a date, `EventFormModal` dropping non-preset categories on edit, Admin category badge color inconsistency vs. `EventCard`, positional `fetch` test mocks, and stale screenshots—all of which I fixed using strict Red-Green-Refactor commits (`69/69` passing) and re-captured in Chrome.

### Reflection
Using AI sped up boilerplate, Zod schemas, Prisma queries, and test scaffolding significantly, but it did not replace checking behavior against real infrastructure. The most valuable parts required hands-on verification: configuring `.env` and Supabase poolers safely without leaking secrets, checking GitHub Actions CI (`postgres:17-alpine`), visually inspecting screenshots, and fixing edge-case state sync and security details flagged during review.
