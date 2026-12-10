/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Verifies client-side route protection (`ProtectedLayout`, `AdminRoute`)
 *    and navbar role visibility for unauthenticated, `USER`, and `ADMIN` visitors.
 * 2. Why This Design Is Optimal:
 *    Uses `MemoryRouter` with `AppRoutes` and pre-populated `localStorage`
 *    sessions while stubbing `fetch` cleanly to test real router transitions.
 * 3. Invariants & Trade-offs:
 *    Proves standard `USER` accounts cannot access `/admin` even via direct URL
 *    navigation and are redirected safely to `/events`.
 */
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '../app/providers';
import { AppRoutes } from '../app/router';
import { setStoredSession } from '../shared/api/http-client';
import type { AuthUser } from '../shared/types/api.types';

function renderAtRoute(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
}

function mockEmptyEventsFetch() {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ success: true, data: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

describe('Router & Admin Role Protection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated visitors on /admin to /login', async () => {
    renderAtRoute('/admin');
    expect(await screen.findByRole('heading', { name: /sign in to stagepass/i })).toBeInTheDocument();
  });

  it('redirects standard USER away from /admin to /events and hides Admin Portal nav', async () => {
    mockEmptyEventsFetch();
    const standardUser: AuthUser = {
      id: 'u-std',
      name: 'Standard User',
      email: 'user@example.com',
      role: 'USER',
      createdAt: '2026-12-10T00:00:00.000Z',
    };
    setStoredSession('fake-jwt', JSON.stringify(standardUser));

    renderAtRoute('/admin');

    expect(await screen.findByRole('heading', { name: /upcoming events/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /admin event management/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /admin portal/i })).toBeNull();
  });

  it('allows ADMIN users onto /admin and displays Admin Portal nav link', async () => {
    mockEmptyEventsFetch();
    const adminUser: AuthUser = {
      id: 'u-adm',
      name: 'Admin User',
      email: 'admin@example.com',
      role: 'ADMIN',
      createdAt: '2026-12-10T00:00:00.000Z',
    };
    setStoredSession('fake-admin-jwt', JSON.stringify(adminUser));

    renderAtRoute('/admin');

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /admin event management/i }),
      ).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /admin portal/i })).toBeInTheDocument();
  });
});
