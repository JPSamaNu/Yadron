/**
 * @yadron/config — base ESLint config (legacy `.eslintrc`-style).
 *
 * Consumers extend this file from their own `.eslintrc.cjs` and register the
 * companion plugin `@yadron/config/eslint-plugin-yadron.cjs` under the name
 * `yadron` so the custom rules resolve:
 *
 * ```js
 * // apps/api/.eslintrc.cjs
 * const yadronPlugin = require('@yadron/config/eslint-plugin-yadron.cjs');
 * module.exports = {
 *   extends: ['@yadron/config/eslint.base.cjs'],
 *   plugins: { yadron: yadronPlugin },
 * };
 * ```
 *
 * Rules are sourced from:
 * - requirement 23.6 — no direct `process.env` outside `infra/config/env.ts`
 * - requirement 27.2 — no hardcoded user-facing strings in Vue templates
 * - requirement 29.2 — module boundary enforcement via `eslint-plugin-boundaries`
 * - requirement 29.3 — named exports only (no default exports)
 * - requirement 29.5 — no `any`
 * - requirement 29.6 — no non-null assertions
 * - design §1.5 — prefer Prisma `include` over post-hoc relation reads
 */

'use strict';

module.exports = {
  root: false,
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint', 'boundaries', 'yadron'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:@typescript-eslint/recommended-requiring-type-checking',
  ],
  rules: {
    // requirement 29.3 — default exports are forbidden, use named exports.
    'no-restricted-syntax': [
      'error',
      {
        selector: 'ExportDefaultDeclaration',
        message: 'Default exports are forbidden. Use named exports. (requirement 29.3)',
      },
    ],

    // requirement 31.5 / design §6.6 — Lucide icons MUST go through the
    // `Icon` wrapper in `@yadron/ui`. The wrapper itself (and only the
    // wrapper) suppresses this rule with an inline disable comment.
    'no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: 'lucide-vue-next',
            message:
              "Import { Icon } from '@yadron/ui' instead of lucide-vue-next directly.",
          },
        ],
        patterns: [
          {
            group: ['lucide-vue-next/*'],
            message:
              "Import { Icon } from '@yadron/ui' instead of lucide-vue-next directly.",
          },
        ],
      },
    ],

    // requirement 29.5 — no `any`.
    '@typescript-eslint/no-explicit-any': 'error',
    // requirement 29.6 — no `!` non-null assertions.
    '@typescript-eslint/no-non-null-assertion': 'error',

    // requirement 23.6 — direct `process.env` is only allowed in the env loader.
    'yadron/no-direct-env': 'error',
    // requirement 27.2 — warn on hardcoded user-facing strings in Vue templates
    // (real enforcement wired in P1.11 once vue-eslint-parser is active).
    'yadron/no-hardcoded-strings': 'warn',
    // design §1.5 — flag Prisma calls that look like they will N+1.
    'yadron/prefer-prisma-include': 'warn',

    // requirement 29.2 — module boundary enforcement.
    'boundaries/no-private': 'error',
  },
  settings: {
    'boundaries/elements': [
      { type: 'module', pattern: 'apps/api/src/modules/*' },
      { type: 'infra', pattern: 'apps/api/src/infra/*' },
      { type: 'feature', pattern: 'apps/web/src/features/*' },
      { type: 'package', pattern: 'packages/*' },
    ],
  },
  overrides: [
    {
      // Vue SFCs require `export default` for their component block, so the
      // named-exports rule must be relaxed in that file type.
      files: ['*.vue'],
      rules: {
        'no-restricted-syntax': 'off',
      },
    },
  ],
  ignorePatterns: ['node_modules', 'dist', 'build', 'coverage', '.turbo'],
};
