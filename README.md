# StagePass — Event Ticket Booking System

A full-stack, strictly test-driven (TDD) **Event Ticket Booking System** engineered with **Node.js, TypeScript, Express, Prisma ORM, Supabase Managed PostgreSQL 17**, and **React + Tailwind CSS**.

---

## Architectural Highlights

- **Strict One-Way Clean Architecture:** Every backend domain (`auth`, `events`, `bookings`) enforces `routes -> controller -> service -> repository -> Prisma / Supabase PostgreSQL`. Controllers contain zero Prisma imports or domain logic; services depend solely on repository TypeScript interfaces for fast unit testing.
- **Zero Overselling & Deadlock-Free Concurrency:** Ticket bookings execute inside PostgreSQL ACID transactions locking the target event row (`SELECT ... FOR UPDATE`). Cancellations acquire locks in canonical parent-before-child order (`events -> bookings`) to eliminate lock-inversion deadlocks while rejecting double-cancellations (`409`).
- **Exact Monetary Arithmetic:** All prices (`ticketPrice`, `unitPrice`, `totalPrice`) use PostgreSQL `DECIMAL(10, 2)` via `Prisma.Decimal` and serialize as fixed two-decimal strings—zero IEEE-754 floating-point drift. Booking prices snapshot immutably at purchase time.
- **Supabase Defense-in-Depth Boundary:** The React SPA communicates **exclusively** with `/api/*` (zero `@supabase/*` SDK imports, enforced via ESLint). All `public` and `test` tables enforce Row Level Security (`ENABLE ROW LEVEL SECURITY`) with zero public PostgREST policies and revoked `anon`/`authenticated` grants.
- **Real PostgreSQL TDD Isolation:** Integration and parallel `Promise.all` concurrency suites execute against an isolated PostgreSQL `?schema=test` schema (`TEST_DATABASE_URL`) rather than in-memory mocks.

### Engineering Documentation
- [Project Structure Contract (STRUCTURE.md)](./STRUCTURE.md)
- [System Architecture](./docs/ARCHITECTURE.md)
- [REST API Contract (11 Endpoints)](./docs/API_CONTRACT.md)
- [Database Schema, Indexes & RLS Design](./docs/DATABASE_SCHEMA.md)
- [Testing Strategy & Concurrency Matrix](./docs/TESTING_STRATEGY.md)
- ADRs: [001 Clean Architecture](./docs/adr/001-layered-clean-architecture.md) · [002 Supabase RLS & Row Locking](./docs/adr/002-supabase-postgres-rls-and-atomic-locking.md) · [003 Backend JWT & RBAC](./docs/adr/003-backend-jwt-rbac-authentication.md)

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend API** | Node.js 22+, TypeScript (`strict: true`), Express 4, Zod, Pino, Helmet, CORS |
| **Auth & Security** | `bcryptjs` password hashing, `jsonwebtoken` (HS256), Role-Based Access Control (`USER` / `ADMIN`) |
| **Persistence** | Prisma ORM (`6.19.3`), Supabase Managed PostgreSQL 17 (or local Docker PostgreSQL 17 fallback) |
| **Frontend SPA** | React 18, TypeScript, Vite, Tailwind CSS, React Router v6, Lucide Icons |
| **Testing & CI** | Vitest, Supertest, React Testing Library, JSDOM, V8 Coverage, GitHub Actions |

---

## Local Setup & Running Instructions

### Prerequisites
- **Node.js `>= 20`** and **npm**
- **Either** a Supabase PostgreSQL project **or** Docker Desktop (`docker compose`) for offline local PostgreSQL 17.

### 1. Environment Configuration
Copy [.env.example](./.env.example) to `.env` at the repository root:

```bash
cp .env.example .env
```

Generate a strong JWT secret (`>= 32` chars):

```bash
openssl rand -base64 48
```

Populate `.env`:
- **Option A — Supabase Managed PostgreSQL:**
  - `DATABASE_URL`: Supabase Transaction Pooler URI (port `6543`, `?pgbouncer=true&sslmode=require&connect_timeout=15`)
  - `DIRECT_URL`: Supabase Session Pooler / Direct URI (port `5432`, `?sslmode=require&connect_timeout=15`)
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

# Provision `test` schema if it does not yet exist
echo "CREATE SCHEMA IF NOT EXISTS test;" | npx prisma db execute --stdin --schema=prisma/schema.prisma

# Apply migrations to `public` runtime schema
npx prisma migrate deploy

# Apply migrations to isolated `test` schema (override both DATABASE_URL and DIRECT_URL)
DATABASE_URL="$TEST_DATABASE_URL" DIRECT_URL="$TEST_DATABASE_URL" npx prisma migrate deploy

# (Supabase) Apply Defense-in-Depth RLS lockdown
# Execute backend/prisma/rls-lockdown.sql via Supabase SQL Editor or MCP

# Seed demo accounts and upcoming events into `public`
npm run prisma:seed
```

```bash
# Frontend setup (from repository root)
cd frontend
npm install
```

### 3. Default Seeded Demo Credentials
Running `npm run prisma:seed` creates idempotent accounts configurable via `SEED_*` env variables:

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

All automated checks were executed after the final code changes against **real Supabase PostgreSQL 17 (`?schema=test`)** for backend integration/concurrency suites and JSDOM for React component specs.

### Command Verification Matrix

| Workspace | Command | Result | Scope |
| :--- | :--- | :--- | :--- |
| `backend` | `npm run test:coverage` | **Passed (`41/41` tests, `7/7` files)** | Unit services (`13`) + Real PostgreSQL API & Concurrency suites (`28`) |
| `backend` | `npm run typecheck` | **Passed (`0` errors)** | Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `noImplicitReturns`) |
| `backend` | `npm run lint` | **Passed (`0` errors, `0` warnings)** | ESLint (`@typescript-eslint/no-explicit-any: error`) |
| `backend` | `npm run build` | **Passed** | `tsc` production emit to `dist/` |
| `frontend` | `npm test` | **Passed (`11/11` tests, `4/4` files)** | EventCard disabled states, BookTicketsModal math/validation, BookingCard cancel rules, AdminRoute guards |
| `frontend` | `npm run typecheck` | **Passed (`0` errors)** | Strict TypeScript across `src/` |
| `frontend` | `npm run lint` | **Passed (`0` errors, `0` warnings)** | ESLint + banned `@supabase/*` import enforcement |
| `frontend` | `npm run build` | **Passed (`859ms`)** | Production Vite bundle (`dist/assets/*.js` `218.48 kB`, CSS `25.95 kB`) |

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
- `event.controller.ts` / `auth.controller.ts`: **95.91%** / **100%** statements / lines

---

## My AI Usage

### AI Tools Used
- **Antigravity (Gemini):** Primary engineering pair-programming assistant inside the IDE, connected to the **Supabase MCP Plugin** and **Chrome Browser (`browse`) MCP** for schema inspection, RLS auditing, TDD cycles, and end-to-end UI verification.

### How I Used AI Across the Development Lifecycle
1. **Architecture & Design Documentation (Phase 0):** Used Antigravity to draft and refine [ARCHITECTURE.md](./docs/ARCHITECTURE.md), [API_CONTRACT.md](./docs/API_CONTRACT.md), [DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md), and the three ADRs before writing application code, establishing the strict `routes -> controller -> service -> repository` boundary and parent-first lock order (`events -> bookings`).
2. **Infrastructure & Supabase Verification (Phase 1):** Connected the Supabase MCP to verify the fresh PostgreSQL 17 instance (`ap-northeast-1`), inspect pooler hostnames (`aws-0-ap-northeast-1.pooler.supabase.com`), apply `backend/prisma/rls-lockdown.sql` across `public` and `test` schemas, and audit Supabase Security & Performance Advisors.
3. **Strict Red -> Green -> Refactor TDD (Phases 2–4):** Directed Antigravity to write failing unit, Supertest integration, and parallel `Promise.all` concurrency tests first, verify expected RED failures in Vitest, implement clean modules to reach GREEN, and extract reusable helpers (`buildAuthResult`, `deleteMany`, `requireUserId`) during REFACTOR commits.
4. **Frontend Implementation & Live Browser Debugging (Phase 5):** Built the React + Tailwind SPA and Vitest + RTL specs. During live Chrome browser verification, discovered a z-index/positioning overlap where bottom-right toast notifications temporarily covered the bottom row's `Edit` button in the Admin table; repositioned toasts to `top-20 right-4` and re-verified the Admin CRUD flow cleanly.

### Personal Reflection *(Review & customize in your own words before submitting)*
- **What worked well:** Enforcing a docs-first phase and strict Red -> Green -> Refactor commits prevented AI from generating monolithic, tightly coupled code and exposed real PostgreSQL concurrency and Prisma pooler nuances (`connect_timeout=15`, `directUrl` override for `test` schema migrations, `maxWait`/`timeout` for WAN row-lock queues) early.
- **Where human judgment mattered:** Ensuring zero secrets entered prompts or git history, verifying Supabase RLS did not use `FORCE ROW LEVEL SECURITY` (which would block backend Prisma queries), and validating the real user/admin UI flows end-to-end in Chrome.

---

> **Submission Checklist Reminder:** Before pushing to GitHub or creating your `.bundle`, export the complete, unedited Antigravity AI session transcript into [`prompts/`](./prompts/).
