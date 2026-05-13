/**
 * Type augmentation for `vue-i18n` (task 10.4).
 *
 * Anchors the `DefineLocaleMessage` schema to the shape of the `es-MX`
 * baseline pack so `t('unknown.key')` becomes a compile error and
 * autocomplete surfaces every real key.
 *
 * Design ref: §1.17 (i18n is first-class, keys are the source of
 * truth). Requirement ref: 27.1.
 */

import 'vue-i18n';

type EsMXMessages = typeof import('@/locales/es-MX.json');

declare module 'vue-i18n' {
  // `DefineLocaleMessage` is the official extension point for pack-
  // shape typing. Anchoring it to the literal JSON type (not a hand
  // copy) keeps the two in lockstep — adding a key to `es-MX.json`
  // automatically narrows the type of every `t(...)` call.
  export interface DefineLocaleMessage extends EsMXMessages {}
}
