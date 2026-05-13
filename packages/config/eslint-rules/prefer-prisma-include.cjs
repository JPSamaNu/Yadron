/**
 * @yadron/config — `prefer-prisma-include` ESLint rule.
 *
 * Design §1.5: Prisma usage must prefer `include` / `select` over raw relation
 * reads that skip eager loading and produce N+1 queries in hot paths. This
 * rule is intended to flag Prisma client calls that iterate results and then
 * dereference relations that were not included.
 *
 * TODO: full logic lives in the PBT-tested version under task 1.4 (covered
 * fully in P0.9). That implementation needs type information from
 * `@typescript-eslint/parser` with `parserOptions.project` set, so the real
 * rule will be activated once the project references are in place.
 *
 * Ships as a no-op placeholder so the plugin surface is stable and
 * consumers can already register `yadron/prefer-prisma-include` in their
 * configs.
 */

'use strict';

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Prefer Prisma `include` / `select` over post-hoc relation reads to avoid N+1 queries. (design §1.5)',
      recommended: true,
    },
    schema: [],
    messages: {
      preferInclude:
        'Prisma query reads a relation that was not included; add it to `include` or `select`. (design §1.5)',
    },
  },
  // Intentional no-op pending the full type-aware implementation. See TODO above.
  create() {
    return {};
  },
};
