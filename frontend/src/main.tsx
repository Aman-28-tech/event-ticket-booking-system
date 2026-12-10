/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Mounts the React 18 SPA root inside `#root`, wrapping `AppRouter` with
 *    top-level `AppProviders`. Contains zero business logic or routing rules.
 * 2. Why This Design Is Optimal:
 *    Keeps DOM bootstrapping minimal and declarative with React `StrictMode`
 *    enabled to surface side-effect bugs during local development.
 * 3. Invariants & Trade-offs:
 *    Requires an element with `id="root"` in `frontend/index.html`.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProviders } from './app/providers';
import { AppRouter } from './app/router';
import './index.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root mount element #root was not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders>
      <AppRouter />
    </AppProviders>
  </StrictMode>,
);
