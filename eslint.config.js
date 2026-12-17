import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  // supabase/functions is Deno TypeScript, linted by the Supabase CLI, not here.
  globalIgnores(['dist', 'dist-e2e', 'test-results', 'dev-dist', 'supabase/functions', 'scripts/collocations/.venv']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    rules: {
      // Capitalised names are components used only as JSX (<Icon />), which this rule cannot see.
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^[A-Z_]' }],
    },
  },
  // Code that runs in Node: one-off scripts, the Vercel function, build config.
  {
    files: ['scripts/**/*.js', 'api/**/*.js', '*.js'],
    languageOptions: {
      globals: globals.node,
    },
  },
])
