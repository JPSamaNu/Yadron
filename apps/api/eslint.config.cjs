/**
 * ESLint flat config for `apps/api`.
 *
 * Composes the rules, settings, and overrides from the shared eslintrc-shaped
 * base config at `@yadron/config/eslint.base.cjs` into a flat config, then
 * registers the plugins under the names the base rules reference (`yadron`,
 * `@typescript-eslint`, `boundaries`). The `yadron` plugin exposes custom
 * rules including `no-direct-env` (requirement 23.6).
 */

'use strict';

const tsParser = require('@typescript-eslint/parser');
const tsPlugin = require('@typescript-eslint/eslint-plugin');
const boundariesPlugin = require('eslint-plugin-boundaries');
const baseConfig = require('@yadron/config/eslint.base.cjs');
const yadronPlugin = require('@yadron/config/eslint-plugin-yadron.cjs');

module.exports = [
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'coverage/**',
      '.turbo/**',
      '**/*.cjs',
    ],
  },
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: 'module',
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      boundaries: boundariesPlugin,
      yadron: yadronPlugin,
    },
    rules: {
      // Pull the exact rule set from the shared base config so the two configs
      // stay in lockstep. New rules in the base automatically flow here.
      ...(baseConfig.rules || {}),
    },
    settings: {
      ...(baseConfig.settings || {}),
    },
  },
];
