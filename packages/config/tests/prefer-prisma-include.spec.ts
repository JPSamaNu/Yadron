/**
 * Rule-tester coverage for `yadron/prefer-prisma-include`.
 *
 * Design §5 / §1.5: Prisma usage must prefer eager loading via `include` /
 * `select` over post-hoc relation reads that cause N+1 query storms in hot
 * code paths.
 *
 * The rule currently ships as a no-op placeholder (see
 * `eslint-rules/prefer-prisma-include.cjs`). This spec locks in that
 * current behavior — the placeholder MUST NOT spuriously report on plain
 * Prisma usage — and leaves `it.todo` entries for the real behavior that
 * will be implemented under task P0.9.
 */

import { RuleTester, type Rule } from 'eslint';
import { describe, it } from 'vitest';

import preferPrismaIncludeRule from '../eslint-rules/prefer-prisma-include.cjs';

const rule = preferPrismaIncludeRule as Rule.RuleModule;

const ruleTester = new RuleTester();

describe('yadron/prefer-prisma-include (design §1.5)', () => {
  it('the no-op placeholder does not flag legitimate Prisma usage', () => {
    ruleTester.run('prefer-prisma-include', rule, {
      valid: [
        // An empty module obviously has nothing to report on.
        {
          name: 'empty module',
          filename: '/repo/apps/api/src/modules/shipments/empty.ts',
          code: 'export {};',
        },
        // A regular Prisma call that already uses `include` — the shape we
        // want to encourage — must not be reported by the placeholder. The
        // snippet is plain ES so the default ESLint parser (espree) is happy.
        {
          name: 'prisma call with explicit include is accepted',
          filename: '/repo/apps/api/src/modules/shipments/list.js',
          code: [
            'function run(prisma) {',
            '  return prisma.shipment.findMany({ include: { label: true } });',
            '}',
          ].join('\n'),
        },
      ],
      invalid: [],
    });
  });

  // The real rule will require type information from @typescript-eslint/parser
  // with `parserOptions.project` configured; both properties land in later
  // phase tasks (design §5, task P0.9).
  it.todo('reports when a relation is dereferenced without include');
  it.todo('reports when a nested relation is read off a find result');
});
