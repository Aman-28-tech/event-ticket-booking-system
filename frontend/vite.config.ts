/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Configures Vite bundling, local API reverse-proxy (`/api`), and JSDOM
 *    Vitest testing for the React frontend SPA.
 * 2. Why This Design Is Optimal:
 *    Proxying `/api` to `http://localhost:4000` in development avoids CORS friction
 *    while `VITE_API_BASE_URL` supports explicit cross-origin deployments.
 * 3. Invariants & Trade-offs:
 *    Runs React Testing Library specs under isolated JSDOM with shared setup.
 */
/// <reference types="vitest" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/tests/setup.ts'],
    include: ['src/tests/**/*.test.{ts,tsx}'],
  },
});
