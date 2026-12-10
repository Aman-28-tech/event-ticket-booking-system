-- ARCHITECTURAL RATIONALE
-- 1. Responsibility & Boundary:
--    Enforces Defense-in-Depth PostgreSQL Row Level Security (RLS) lockdown
--    and Data API privilege revocation across all `public` and `test` tables,
--    while ensuring the isolated `test` schema exists for Vitest suites.
-- 2. Why This Design Is Optimal:
--    Supabase automatically exposes `public` schema tables over PostgREST when
--    `anon` or `authenticated` roles retain access. Enabling RLS with ZERO
--    permissive policies and revoking role grants ensures PostgREST cannot
--    bypass our Express API, JWT auth, Zod validation, or RBAC middleware.
-- 3. Invariants & Trade-offs:
--    Omits `FORCE ROW LEVEL SECURITY` intentionally so the backend's privileged
--    `postgres` connection role (`BYPASSRLS`) runs Prisma transactions cleanly
--    without artificial session-variable overhead; assumes no frontend Supabase SDK use.

-- Lock down all application and migration tables in `public` against Data API bypass.
ALTER TABLE IF EXISTS public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public._prisma_migrations ENABLE ROW LEVEL SECURITY;

-- Belt-and-suspenders: revoke direct table privileges from Supabase PostgREST roles.
REVOKE ALL ON TABLE public.users FROM anon, authenticated;
REVOKE ALL ON TABLE public.events FROM anon, authenticated;
REVOKE ALL ON TABLE public.bookings FROM anon, authenticated;
REVOKE ALL ON TABLE public._prisma_migrations FROM anon, authenticated;

-- Provision and lock down the isolated `test` schema for Vitest + Supertest suites.
CREATE SCHEMA IF NOT EXISTS test;
REVOKE ALL ON SCHEMA test FROM anon, authenticated;
ALTER TABLE IF EXISTS test.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS test.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS test.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS test._prisma_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA test FROM anon, authenticated;
