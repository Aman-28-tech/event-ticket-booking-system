/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Registers Tailwind CSS and Autoprefixer PostCSS plugins for Vite builds.
 * 2. Why This Design Is Optimal:
 *    Standard minimal PostCSS pipeline avoids unnecessary CSS preprocessors
 *    while ensuring cross-browser vendor prefixes in production builds.
 * 3. Invariants & Trade-offs:
 *    Keep configuration declarative and static for deterministic builds.
 */
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
