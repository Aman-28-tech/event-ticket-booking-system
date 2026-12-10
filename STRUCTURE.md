Project Structure & Architecture Guide (STRUCTURE.md)

This repository follows a clean, vertically modular monorepo architecture built to Google and Amazon production engineering standards. Every directory enforces a single, unambiguous architectural boundary, backed by Supabase Managed PostgreSQL, Node.js/TypeScript + Express + Prisma, and React + TypeScript + Tailwind CSS.

1. Repository Layout

event-ticket-booking-system/
├── .github/
│   └── workflows/
│       └── ci.yml                          # Automated typecheck, lint, unit & integration tests
├── docs/                                   # Engineering design docs & ADRs (authored before code)
│   ├── ARCHITECTURE.md                     # System context, layered boundaries & concurrency design
│   ├── API_CONTRACT.md                     # Complete spec for all 11 REST endpoints & error codes
│   ├── DATABASE_SCHEMA.md                  # ERD, Decimal pricing, indexes, RLS & test schema isolation
│   ├── TESTING_STRATEGY.md                 # Red-Green-Refactor TDD workflow & concurrency matrix
│   ├── screenshots/                        # Verified UI screenshots embedded in README.md
│   └── adr/                                # Architecture Decision Records (Context -> Decision -> Trade-offs)
│       ├── 001-layered-clean-architecture.md
│       ├── 002-supabase-postgres-rls-and-atomic-locking.md
│       └── 003-backend-jwt-rbac-authentication.md
├── prompts/                                # MANDATORY raw, unedited AI chat exports for assessment
│   └── .gitkeep
├── backend/                                # Node.js + TypeScript + Express + Prisma + Supabase PostgreSQL
│   ├── prisma/
│   │   ├── schema.prisma                   # Relational models, enums, unique constraints & indexes
│   │   ├── migrations/                     # Versioned SQL migrations applied to Supabase PostgreSQL
│   │   ├── rls-lockdown.sql                # Defense-in-Depth Supabase RLS deny-all PostgREST policies
│   │   └── seed.ts                         # Idempotent seed script (Admin, demo user & sample events)
│   ├── src/
│   │   ├── config/                         # Fail-fast configuration & structured telemetry
│   │   │   ├── env.ts                      # Zod-validated environment contract (fails fast on boot)
│   │   │   └── logger.ts                   # Structured JSON logger (Pino)
│   │   ├── shared/                         # Cross-cutting infrastructure primitives
│   │   │   ├── database/
│   │   │   │   └── prisma.client.ts        # Singleton PrismaClient pool + graceful shutdown hook
│   │   │   ├── errors/
│   │   │   │   ├── app-error.ts            # Typed domain/HTTP exception hierarchy
│   │   │   │   └── error-codes.ts          # Stable machine-readable error codes
│   │   │   ├── http/
│   │   │   │   ├── api-response.ts         # Standardized JSON response envelopes
│   │   │   │   └── request-id.ts           # Correlation ID middleware (X-Request-Id)
│   │   │   └── middleware/
│   │   │       ├── auth.middleware.ts      # Bearer JWT verification (HS256 pinned) & req.user binding
│   │   │       ├── rbac.middleware.ts      # Role-based authorization guard (ADMIN / USER)
│   │   │       ├── rate-limit.middleware.ts # Bounded per-IP sliding/fixed-window rate limiter (/api/auth/*)
│   │   │       ├── validate.middleware.ts  # Zod body/query/params validation boundary
│   │   │       └── error-handler.middleware.ts # Global safe error serializer & Prisma mapper
│   │   ├── modules/                        # Feature-sliced vertical domains (Clean Architecture)
│   │   │   ├── auth/
│   │   │   │   ├── auth.routes.ts          # Express router wiring (/api/auth/*)
│   │   │   │   ├── auth.schema.ts          # Zod schemas for register & login
│   │   │   │   ├── auth.controller.ts      # HTTP transport adapter only
│   │   │   │   ├── auth.service.ts         # Hashing, credential check & JWT issuance
│   │   │   │   └── auth.repository.ts      # Prisma persistence layer for Users
│   │   │   ├── events/
│   │   │   │   ├── event.routes.ts         # Express router wiring (/api/events/*)
│   │   │   │   ├── event.schema.ts         # Zod schemas for CRUD, search filters & add-seats
│   │   │   │   ├── event.controller.ts     # HTTP transport adapter only
│   │   │   │   ├── event.service.ts        # Unique code rules, upcoming filters & search validation
│   │   │   │   └── event.repository.ts     # Indexed queries & parameterized search filters
│   │   │   └── bookings/
│   │   │       ├── booking.routes.ts       # Express router wiring (/api/events/:id/book, /api/bookings/*)
│   │   │       ├── booking.schema.ts       # Zod schemas for ticket count validation
│   │   │       ├── booking.controller.ts   # HTTP transport adapter only
│   │   │       ├── booking.service.ts      # Domain orchestration for booking & cancellation rules
│   │   │       └── booking.repository.ts   # ACID transactions with SELECT ... FOR UPDATE row locks
│   │   ├── app.ts                          # Express app factory (exported cleanly for Supertest)
│   │   └── server.ts                       # Process bootstrap, DB health probe & SIGTERM handler
│   ├── tests/
│   │   ├── setup/
│   │   │   ├── test-db.ts                  # Isolated Supabase `test` schema lifecycle & truncation
│   │   │   └── factories.ts                # Deterministic test builders (users, events, bookings)
│   │   ├── unit/                           # Pure domain service & middleware tests
│   │   │   ├── auth.service.test.ts
│   │   │   ├── event.service.test.ts
│   │   │   ├── booking.service.test.ts
│   │   │   └── rate-limit.middleware.test.ts
│   │   └── integration/                    # Full HTTP + real Supabase PostgreSQL `test` schema suites
│   │       ├── auth.api.test.ts
│   │       ├── events.api.test.ts
│   │       ├── bookings.api.test.ts
│   │       └── booking-concurrency.test.ts # Parallel booking & double-cancel race-condition tests
│   ├── package.json
│   ├── tsconfig.json
│   └── vitest.config.ts
├── frontend/                               # React + TypeScript + Vite + Tailwind CSS SPA
│   ├── src/
│   │   ├── app/
│   │   │   ├── providers.tsx               # AuthProvider & ToastProvider composition
│   │   │   └── router.tsx                  # Authenticated & Admin-only route guards
│   │   ├── shared/
│   │   │   ├── api/
│   │   │   │   └── http-client.ts          # Typed API client (attaches Bearer JWT, normalizes errors)
│   │   │   ├── components/                 # Accessible design-system primitives
│   │   │   │   ├── Badge.tsx
│   │   │   │   ├── Button.tsx
│   │   │   │   ├── Input.tsx
│   │   │   │   ├── Modal.tsx
│   │   │   │   └── Navbar.tsx
│   │   │   ├── types/
│   │   │   │   └── api.types.ts            # Strict TypeScript DTOs matching API_CONTRACT.md
│   │   │   └── utils/
│   │   │       └── formatters.ts           # Currency, UTC-to-local date & status formatters
│   │   ├── features/                       # Feature-sliced UI modules mirroring backend domains
│   │   │   ├── auth/
│   │   │   │   ├── api/auth.api.ts
│   │   │   │   ├── context/AuthContext.tsx
│   │   │   │   └── pages/
│   │   │   │       ├── LoginPage.tsx
│   │   │   │       └── RegisterPage.tsx
│   │   │   ├── events/
│   │   │   │   ├── api/events.api.ts
│   │   │   │   ├── components/
│   │   │   │   │   ├── EventCard.tsx
│   │   │   │   │   ├── EventFilters.tsx
│   │   │   │   │   └── BookTicketsModal.tsx
│   │   │   │   └── pages/
│   │   │   │       └── EventsDashboardPage.tsx
│   │   │   ├── bookings/
│   │   │   │   ├── api/bookings.api.ts
│   │   │   │   ├── components/BookingCard.tsx
│   │   │   │   └── pages/MyBookingsPage.tsx
│   │   │   └── admin/
│   │   │       ├── components/
│   │   │       │   ├── EventFormModal.tsx
│   │   │       │   └── AddSeatsModal.tsx
│   │   │       └── pages/AdminEventsPage.tsx
│   │   ├── tests/                          # Vitest + React Testing Library UI behavior specs
│   │   ├── main.tsx
│   │   └── index.css                       # Tailwind CSS v4/v3 entry & design tokens
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── docker-compose.yml                      # Optional local PostgreSQL fallback for offline reviewers
├── .env.example                            # Documented Supabase & JWT environment template (no secrets)
├── STRUCTURE.md                            # This project architecture & directory contract
└── README.md                               # Setup guide, screenshots, test report & "My AI Usage"


2. Architectural Boundaries & Dependency Rules

Strict One-Way Backend Dependency Flow:
routes → controller → service → repository → Prisma / Supabase PostgreSQL

Controllers parse validated HTTP input and serialize HTTP responses. They never import Prisma or enforce business rules.

Services enforce all domain invariants (unique codes, seat bounds, cancellation eligibility) and depend only on repository interfaces—never Express Request or Response.

Repositories own Prisma queries, explicit SQL row locking (SELECT ... FOR UPDATE), and PostgreSQL ACID transaction boundaries.

Supabase Security Boundary (Defense-in-Depth):

The React SPA never queries Supabase directly; all traffic flows through /api/*.

Row Level Security (RLS) is enabled on every public table in Supabase with zero public PostgREST policies, ensuring compromised or guessed Supabase anon keys cannot read or mutate application data.

Database Isolation for TDD:

Application runtime connects to Supabase's public schema (DATABASE_URL).

Automated Vitest + Supertest integration and concurrency suites connect to an isolated PostgreSQL test schema (TEST_DATABASE_URL with ?schema=test), guaranteeing real PostgreSQL behavior without risking development or seeded data.

Naming Conventions:

Backend files: kebab-case with explicit architectural role suffixes (*.routes.ts, *.controller.ts, *.service.ts, *.repository.ts, *.schema.ts, *.test.ts).

Frontend components & pages: PascalCase.tsx; API clients, hooks, and utilities use kebab-case.ts or camelCase.ts.

Database columns: snake_case in PostgreSQL mapped cleanly to camelCase via Prisma @map / @@map.

Mandatory File-Top Documentation:

Every source file opens with an ARCHITECTURAL RATIONALE comment block documenting its responsibility, why its design pattern is optimal, and the invariants it upholds.