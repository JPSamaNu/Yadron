/**
 * Vitest configuration for `@yadron/ui` (task 11.4).
 *
 * Component specs run in `jsdom` so we can mount Vue SFCs with
 * `@vue/test-utils` and exercise DOM behavior (focus rings, ARIA
 * attributes, keyboard interaction). The `@vitejs/plugin-vue`
 * plugin is wired up so tests can import `.vue` files directly.
 *
 * CSS is disabled (`css: false`) because component logic tests
 * care about markup and semantics; visual regressions live in
 * Storybook + Chromatic (task 11.3 and §8.4). Skipping CSS keeps
 * the test suite fast and avoids pulling style bundles into jsdom.
 *
 * The `@/` alias mirrors `packages/ui/src/` so future component
 * specs can use the same import shape as the package itself.
 *
 * Design refs: §1.19 (Vitest), §6 (UI layer), §6.8 (token model).
 * Requirement refs: 29.1 (TypeScript everywhere), 31.1 (component specs).
 */

import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/tests/setup.ts'],
    include: ['src/**/*.{spec,test}.ts'],
    // CSS tokens are irrelevant to component logic tests; visual
    // checks live in Storybook (task 11.3).
    css: false,
  },
});
