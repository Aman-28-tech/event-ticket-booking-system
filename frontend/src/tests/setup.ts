/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Configures Vitest JSDOM matchers (`@testing-library/jest-dom`) and resets
 *    client storage cleanly between frontend test cases.
 * 2. Why This Design Is Optimal:
 *    Shared deterministic setup prevents localStorage leaks across auth and
 *    router guard tests without duplicating cleanup hooks in every spec.
 * 3. Invariants & Trade-offs:
 *    Runs automatically before each test file via `vite.config.ts`.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
  localStorage.clear();
});
