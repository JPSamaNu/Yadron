/**
 * ESLint flat config for `apps/web`.
 *
 * Composes the shared `@yadron/config/eslint.base.cjs` with `eslint-plugin-vue`
 * for single-file component linting. Matches the shape `apps/api` uses so
 * rule updates in the base flow to both apps automatically.
 */

'use strict';

const tsParser = require('@typescript-eslint/parser');
const tsPlugin = require('@typescript-eslint/eslint-plugin');
const vuePlugin = require('eslint-plugin-vue');
const vueParser = require('vue-eslint-parser');
const boundariesPlugin = require('eslint-plugin-boundaries');
const baseConfig = require('@yadron/config/eslint.base.cjs');
const yadronPlugin = require('@yadron/config/eslint-plugin-yadron.cjs');

module.exports = [
  {
    ignores: ['dist/**', 'node_modules/**', 'coverage/**', '.turbo/**', '**/*.cjs'],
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
        extraFileExtensions: ['.vue'],
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      boundaries: boundariesPlugin,
      yadron: yadronPlugin,
    },
    rules: {
      ...(baseConfig.rules || {}),
    },
    settings: {
      ...(baseConfig.settings || {}),
    },
  },
  {
    files: ['src/**/*.vue'],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tsParser,
        ecmaVersion: 2022,
        sourceType: 'module',
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
        extraFileExtensions: ['.vue'],
      },
    },
    plugins: {
      '@typescript-eslint': tsPlugin,
      boundaries: boundariesPlugin,
      vue: vuePlugin,
      yadron: yadronPlugin,
    },
    rules: {
      ...(baseConfig.rules || {}),
      // SFCs use `export default` for the component object; base config
      // already relaxes `no-restricted-syntax` for `.vue` files.
      'no-restricted-syntax': 'off',
    },
    settings: {
      ...(baseConfig.settings || {}),
    },
  },
];
