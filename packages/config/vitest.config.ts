import { defineConfig } from 'vitest/config';

/**
 * Vitest configuration for `@yadron/config`.
 *
 * The test surface is intentionally small: we exercise the custom ESLint rules
 * that ship in `eslint-rules/` via ESLint's `RuleTester`. Tests run in a Node
 * environment — there is no DOM involved.
 */
export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
    passWithNoTests: true,
  },
});
