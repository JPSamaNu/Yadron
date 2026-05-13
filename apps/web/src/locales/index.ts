/**
 * `vue-i18n` bootstrap (task 10.4).
 *
 * Exports the shared i18n instance consumed by `main.ts` and test
 * utilities. Composition API mode is mandatory (`legacy: false`) so
 * `<script setup>` components can call `useI18n()` and get a typed
 * `t` function — the typing augmentation lives in
 * `src/types/i18n-messages.d.ts`.
 *
 * Design refs: §1.17 (vue-i18n + ICU messages + per-country tax
 * config), §8.1 (`i18n-and-money.md` steering).
 * Requirement refs: 27.1 (every user-facing string is a translation
 * key), 27.4 (ICU plural/gender support).
 *
 * Locale inventory:
 *   - `es-MX` — baseline, fully populated (design Q7: Phase 1 ships
 *     with es-MX only; en-US gets its real values in task 74.1).
 *   - `en-US` — scaffolded with the same key shape so TypeScript's
 *     strict checking catches key drift; values are prefixed with
 *     `[en-US]` until translation lands.
 */

import { createI18n } from 'vue-i18n';

import enUS from './en-US.json';
import esMX from './es-MX.json';

/** Canonical default locale tag for the platform. */
export const DEFAULT_LOCALE = 'es-MX';

/** Tags for every locale the SPA ships today. */
export const SUPPORTED_LOCALES = ['es-MX', 'en-US'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

/**
 * Message schema is anchored to `es-MX` — the baseline pack. `vue-i18n`
 * validates every other locale against this shape at compile time via
 * the `DefineLocaleMessage` augmentation in `types/i18n-messages.d.ts`.
 */
export type MessageSchema = typeof esMX;

/**
 * Build a fresh i18n instance. Factory-exposed (and not just the
 * singleton) so test helpers can mount components with an isolated
 * translator without leaking state across specs.
 */
export function createAppI18n(): ReturnType<typeof createI18n> {
  return createI18n({
    legacy: false,
    locale: DEFAULT_LOCALE,
    fallbackLocale: DEFAULT_LOCALE,
    missingWarn: false,
    fallbackWarn: false,
    messages: {
      'es-MX': esMX,
      'en-US': enUS,
    },
  });
}

/**
 * Process-wide i18n singleton. `main.ts` installs this on the app;
 * components that need `t` outside of a setup context (store actions,
 * notification helpers) can import it directly.
 */
export const i18n = createAppI18n();
