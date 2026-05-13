/**
 * Vitest configuration for `@yadron/web` (task 10.1–10.3).
 *
 * - `jsdom` environment because router + stores rely on `document`
 *   and `window` globals (cookie parsing, `history`).
 * - Inherits the vite config so SFC imports and the `@/` alias work
 *   uniformly in tests.
 * - Matches `*.spec.ts` under `src/**` so unit tests live next to
 *   the code they cover.
 */

import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ['src/**/*.spec.ts'],
      environment: 'jsdom',
      globals: false,
      passWithNoTests: true,
      setupFiles: [],
    },
  }),
);
