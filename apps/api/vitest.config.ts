import { defineConfig } from 'vitest/config';

/**
 * Vitest configuration for `@yadron/api`.
 *
 * Requirement 23.6 — unit tests around `ConfigService` and the zod env schema
 * live colocated with the source in `src/**\/tests/*.spec.ts`. Coverage is
 * gated on the config surface so the single env loader stays well-tested.
 *
 * Design refs: §1.19 (Vitest is the pinned unit/property runner), §1.20
 * (secrets management — the env schema is the only allowed `process.env`
 * reader).
 */
export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    environment: 'node',
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      include: [
        'src/infra/config/env.ts',
        'src/infra/config/config.service.ts',
      ],
      exclude: ['src/infra/config/**/tests/**'],
      thresholds: {
        lines: 90,
        branches: 85,
        functions: 90,
        statements: 90,
      },
    },
  },
});
