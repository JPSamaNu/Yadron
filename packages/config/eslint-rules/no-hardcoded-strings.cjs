/**
 * @yadron/config — `no-hardcoded-strings` ESLint rule.
 *
 * Enforces requirement 27.2: user-facing strings in Vue `<template>` blocks
 * must go through `vue-i18n` (`$t()` / `t()`), never inlined as literal text.
 *
 * TODO: real implementation in task P1.11 once `vue-eslint-parser` is wired
 * into the base config. Accurate template-text detection requires the Vue
 * AST produced by that parser; stubbing it with a JS-only visitor would
 * produce false positives across `.ts` files.
 *
 * Ships as a no-op so the plugin surface is stable and consumers can already
 * register `yadron/no-hardcoded-strings` in their configs.
 */

'use strict';

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Forbid user-facing hardcoded strings in Vue templates; route them through vue-i18n. (requirement 27.2)',
      recommended: true,
    },
    schema: [],
    messages: {
      hardcodedString:
        'Hardcoded user-facing string detected. Use $t() from vue-i18n. (requirement 27.2)',
    },
  },
  // Intentional no-op: returns an empty visitor until the Vue template parser
  // is wired up. See TODO above.
  create() {
    return {};
  },
};
