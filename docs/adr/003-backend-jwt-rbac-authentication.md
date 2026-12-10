# ADR 003: Backend-Owned JWT Authentication & RBAC Middleware

- **Status:** Accepted
- **Date:** 2026-12-10
- **Context:** Authentication, Role-Based Access Control (RBAC), and Frontend-Backend Separation

---

## Context

Because Supabase provides a hosted GoTrue authentication service alongside PostgreSQL, a common shortcut is importing `@supabase/supabase-js` in the React SPA and letting the browser authenticate directly with Supabase. However, that approach creates several architectural problems for this system:
1. Tight coupling to a specific BaaS vendor rather than a portable REST API (`Node/Express + PostgreSQL`).
2. External auth rate limits, email confirmation flows, and third-party network latency interfere with deterministic TDD integration tests (`409 Conflict` duplicate email, `401 Unauthorized` invalid credentials, offline Docker execution).
3. Role claims (`USER` vs. `ADMIN`) must be authoritatively enforced on backend endpoints without relying on client-supplied metadata.

## Decision

Implement authentication and authorization entirely inside the Express backend against our PostgreSQL `users` table:
1. **Password Hashing:** Hash user passwords with `bcryptjs` (configurable cost factor, default `12` in runtime / fast configurable rounds in test env if desired, strictly one-way salted hash stored in `users.password_hash`).
2. **Stateless JWT Issuance & Verification:** Sign compact HS256 JWTs (`jsonwebtoken`) containing minimal claims (`sub` = user UUID, `email`, `role`) using a Zod-validated `JWT_SECRET` (`>= 32` characters). Verification explicitly pins `{ algorithms: ['HS256'] }`.
3. **Security Hardening:**
   - `POST /api/auth/register` unconditionally sets `role = USER` (stripping any client-supplied `role` field to defeat mass-assignment privilege escalation) and normalizes emails to lowercase.
   - `POST /api/auth/login` executes a dummy cost-12 `bcryptjs` comparison (`DUMMY_BCRYPT_HASH`) when the email does not exist and returns an identical `401 Invalid email or password` response for both unknown emails and wrong passwords to prevent timing/enumeration leaks.
   - **Public Auth Rate Limiting:** `/api/auth/login` and `/api/auth/register` apply bounded per-IP quota enforcement (`createRateLimitMiddleware` via `AUTH_RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_WINDOW_MS`), emitting `X-RateLimit-*` + `Retry-After` headers and returning `429 RATE_LIMITED` before spending bcrypt CPU under credential-stuffing bursts. Bounded `maxTrackedKeys` eviction prevents unbounded heap growth.
   - `auth.middleware.ts` extracts `Authorization: Bearer <token>`, verifies signature/expiry, validates payload structure, and binds `req.user`.
   - `rbac.middleware.ts` enforces `requireRole('ADMIN')` (`403 Forbidden`) on administrative endpoints while `booking.service.ts` enforces strict resource ownership (`booking.userId === req.user.id`, `403` even for `ADMIN`) on cancellation.
4. **Zero Frontend Supabase Coupling:** The React SPA never imports `@supabase/supabase-js` and communicates exclusively with `/api/*` via `http-client.ts`.

## Consequences & Trade-offs

- **Pros:**
  - Deterministic HTTP status codes (`201`, `401`, `403`, `409`), zero external network flakiness in Vitest suites, and full offline portability with Docker PostgreSQL.
  - Clean separation between client transport and server-side RBAC enforcement.
- **Trade-offs & Evolution Path:**
  - Stateless JWTs remain valid until `JWT_EXPIRES_IN` expires (avoiding a database read on every authenticated API request in v1); mitigated by short expiry (`1d`) and never storing sensitive claims. If immediate global revocation is required later, add a nullable/integer `token_version` column on `users` and verify `payload.ver === user.tokenVersion` (or a Redis blocklist indexed by `jti`).
  - Rate-limit counters reside in per-process bounded memory (`Map`); horizontally scaled multi-instance deployments should back `createRateLimitMiddleware` with Redis `INCR`/`PEXPIRE`.
