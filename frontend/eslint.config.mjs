/**
 * ARCHITECTURAL RATIONALE
 * 1. Responsibility & Boundary:
 *    Configures ESLint 9 rules for the React + TypeScript frontend (`src/`).
 * 2. Why This Design Is Optimal:
 *    Enforces `no-explicit-any` alongside React Hooks correctness rules and
 *    explicitly bans importing `@supabase/supabase-js` inside frontend code so
 *    the API-only architectural boundary stays enforced by CI lint.
 * 3. Invariants & Trade-offs:
 *    Any direct import of Supabase SDK triggers an immediate lint failure.
 */
import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@supabase/*'],
              message: 'Frontend must communicate exclusively with the Express REST API (/api/*).',
            },
          ],
        },
      ],
    },
  },
);
