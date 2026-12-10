/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Configures Tailwind CSS theme tokens (editorial slate/indigo palette,
 *    crisp typography, and brand color scale) for the frontend SPA.
 * 2. Why This Design Is Optimal:
 *    Using plain ESM JavaScript (`tailwind.config.js`) with JSDoc typing avoids
 *    Sucrase TypeScript transpiler overhead inside Tailwind v3 PostCSS loading
 *    while preserving IDE autocomplete and theme consistency.
 * 3. Invariants & Trade-offs:
 *    Scans only `index.html` and `src/**\/*.{ts,tsx}` to keep CSS bundles compact.
 */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        brand: {
          50: '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          800: '#3730a3',
          900: '#312e81',
        },
      },
    },
  },
  plugins: [],
};
