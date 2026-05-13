/**
 * Icon size mapping (design §6.6).
 *
 * Semantic sizes are the public contract; raw pixel values live here so
 * `Icon.vue` stays free of magic numbers. The three-step scale matches
 * the design-system convention used by Button/Input:
 *
 *   sm → 16px (inline with body text)
 *   md → 20px (default, balanced for list rows and cards)
 *   lg → 24px (large affordances and EmptyState illustrations)
 *
 * Keeping this as a plain TS constant — rather than deriving from a CSS
 * custom property — avoids a jsdom/SSR round-trip in specs and lets the
 * component assign numeric `width`/`height` attributes that serializes
 * predictably in snapshots.
 */

export const ICON_SIZE_PX = {
  sm: 16,
  md: 20,
  lg: 24,
} as const;

export type IconSize = keyof typeof ICON_SIZE_PX;
