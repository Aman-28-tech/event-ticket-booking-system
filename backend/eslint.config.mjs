/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Configures ESLint 9 flat rules for backend TypeScript source and test
 *    files only; performs static analysis without modifying runtime behavior.
 * 2. Why This Design Is Optimal:
 *    Enforces `@typescript-eslint/no-explicit-any` and strict unused-variable
 *    diagnostics at CI time so zero `any` escapes review across src/ and tests/.
 * 3. Invariants & Trade-offs:
 *    Requires consistent type safety even inside Vitest doubles and factories,
 *    trading minor verbosity in test builders for full compiler-backed rigor.
 */
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'coverage/**', 'node_modules/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-console': 'error',
    },
  },
);
