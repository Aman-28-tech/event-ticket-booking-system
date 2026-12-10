# ADR 001: Vertically Sliced Clean Architecture & Dependency Inversion

- **Status:** Accepted
- **Date:** 2026-12-10
- **Context:** Event Ticket Booking System Backend (`Node.js / TypeScript / Express / Prisma`)

---

## Context

In fast-growing Express applications, handlers frequently mix HTTP request parsing, input validation, business invariants, and raw database queries inside route callbacks. That coupling causes:
1. Slow, brittle unit tests that require booting a database for pure business-rule assertions.
2. Hidden side effects when business invariants (like seat bounds or ownership checks) are duplicated across endpoints.
3. Difficult refactoring if persistence or HTTP transport libraries change.

## Decision

Organize `backend/src/modules/` by vertical business domain (`auth`, `events`, `bookings`) and enforce a strict one-way dependency flow inside every module:

`routes -> controller -> service -> repository -> Prisma / Supabase PostgreSQL`

Concrete rules:
1. **Routes (`*.routes.ts`):** Register Express middlewares (`authenticate`, `requireRole`, `validate`) and bind controller handlers.
2. **Schemas (`*.schema.ts`):** Declarative Zod input contracts separating HTTP payload sanitization from domain logic.
3. **Controllers (`*.controller.ts`):** Pure HTTP transport adapters—read validated DTOs and `req.user`, delegate to services, return `ApiResponse`. Controllers **never** import `PrismaClient` or compute domain logic.
4. **Services (`*.service.ts`):** Own domain rules (role assignment, code normalization, range checks, booking/cancel rules). Services depend strictly on TypeScript repository interfaces (`IAuthRepository`, `IEventRepository`, `IBookingRepository`) injected via constructor DI and **never** import Express `Request` or `Response`.
5. **Repositories (`*.repository.ts`):** Implement repository interfaces using Prisma ORM, parameterized queries, and explicit PostgreSQL ACID transactions.

## Consequences & Trade-offs

- **Pros:**
  - Domain services run pure unit tests in milliseconds via lightweight in-memory repository doubles.
  - Clear single-responsibility files simplify code review and TDD progression (`Red -> Green -> Refactor`).
  - Zero cross-layer leakage of SQL errors or HTTP transport concerns.
- **Trade-offs:**
  - Introduces slightly more boilerplate (interface + DTO types per module) compared to fat controllers; worthwhile for strict testability and long-term maintainability.
