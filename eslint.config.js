import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import i18next from 'eslint-plugin-i18next'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      jsxA11y.flatConfigs.recommended,
      i18next.configs['flat/recommended'],
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      // No static text in JSX — every visible string must come from the locales
      'i18next/no-literal-string': ['error', {
        mode: 'jsx-text-only',
        words: {
          exclude: [
            '[0-9!-/:-@[-`{-~]+', // numbers and ASCII punctuation (plugin default)
            '[A-Z_-]+',           // CONSTANTS (plugin default)
            '^[^A-Za-z0-9\\u00C0-\\u024F]+$', // emoji / symbols only (decorative)
            '^writerclub\\.app/@?$',          // the app's own URL
          ],
        },
      }],
      // Existing code violates these two React rules; keep them visible without blocking commits
      'react-hooks/set-state-in-effect': 'warn',
      'react-refresh/only-export-components': 'warn',
    },
  },
  {
    // Tests and the legal pages (intentionally static, bilingual text) may use literal strings
    files: ['**/*.test.{ts,tsx}', 'src/routes/privacy/**'],
    rules: { 'i18next/no-literal-string': 'off' },
  },
])
