/**
 * @yadron/config — local ESLint plugin bundling Yadron's custom rules.
 *
 * Register this plugin in a consuming config under the name `yadron` so the
 * rule keys `yadron/no-direct-env`, `yadron/no-hardcoded-strings`, and
 * `yadron/prefer-prisma-include` resolve correctly. See the README for a full
 * example.
 */

'use strict';

module.exports = {
  rules: {
    'no-direct-env': require('./eslint-rules/no-direct-env.cjs'),
    'no-hardcoded-strings': require('./eslint-rules/no-hardcoded-strings.cjs'),
    'prefer-prisma-include': require('./eslint-rules/prefer-prisma-include.cjs'),
  },
};
