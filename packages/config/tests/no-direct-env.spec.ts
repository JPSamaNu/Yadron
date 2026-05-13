/**
 * Rule-tester coverage for `yadron/no-direct-env`.
 *
 * Requirement 23.6: reading `process.env` directly is forbidden everywhere
 * except the single config entrypoint at `apps/api/src/infra/config/env.ts`.
 * Every other site must go through `ConfigService`.
 *
 * Design refs: §5 (code conventions: single env loader).
 */

import { RuleTester, type Rule } from 'eslint';
import { describe, it } from 'vitest';

import noDirectEnvRule from '../eslint-rules/no-direct-env.cjs';

const rule = noDirectEnvRule as Rule.RuleModule;

const ruleTester = new RuleTester();

describe('yadron/no-direct-env (requirement 23.6)', () => {
  it('reports only when `process.env` is read outside the allowed loader', () => {
    ruleTester.run('no-direct-env', rule, {
      valid: [
        // The env loader itself is the one place that may read `process.env`.
        {
          name: 'allows process.env inside apps/api/src/infra/config/env.ts',
          filename: '/repo/apps/api/src/infra/config/env.ts',
          code: 'const host = process.env.HOST;',
        },
        // A `.env` property on a non-`process` identifier is unrelated.
        {
          name: 'ignores `someOtherObject.env.FOO` (not process)',
          filename: '/repo/apps/api/src/modules/auth/service.ts',
          code: 'const x = someOtherObject.env.FOO;',
        },
        // Files that do not mention `process.env` at all are trivially fine.
        {
          name: 'ignores files that never reference process.env',
          filename: '/repo/apps/web/src/main.ts',
          code: 'const x = 42; export {};',
        },
      ],
      invalid: [
        // Classic dotted access outside the loader → one violation.
        {
          name: 'flags `process.env.FOO` inside modules/auth',
          filename: '/repo/apps/api/src/modules/auth/service.ts',
          code: 'const token = process.env.FOO;',
          errors: [{ messageId: 'noDirectEnv' }],
        },
        // Computed-string access `process.env['BAR']` is equivalent and must
        // also be flagged. Using the web app path confirms the allowlist is
        // scoped to the API env loader only.
        {
          name: 'flags computed `process.env["BAR"]` inside apps/web',
          filename: '/repo/apps/web/src/main.ts',
          code: "const api = process.env['BAR'];",
          errors: [{ messageId: 'noDirectEnv' }],
        },
      ],
    });
  });
});
