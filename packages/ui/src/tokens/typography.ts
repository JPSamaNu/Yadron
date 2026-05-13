/**
 * Typography tokens — Yadron design system (design §6.3).
 *
 * Font pairing:
 *   - Display + UI: Inter (variable, 100–900).
 *   - Monospace (data, codes, tracking numbers): JetBrains Mono.
 *
 * Fonts are bundled locally via Fontsource — never Google CDN (PII residency).
 *
 * Type scale uses `rem` so root-font-size adjustments cascade predictably.
 * Numeric px values live only in `index.css` as fallbacks.
 */

export const fontFamily = {
  sans:
    "'Inter', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, 'Courier New', monospace",
} as const;

/** Modular scale, ratio 1.125 (minor third) — conservative for data density. */
export const fontSize = {
  xs: '0.6875rem', // 11px — meta, captions
  sm: '0.8125rem', // 13px — table cells, form helpers
  base: '0.875rem', // 14px — body
  md: '1rem', // 16px — inputs, buttons
  lg: '1.125rem', // 18px — section headers
  xl: '1.375rem', // 22px — page subheadings
  '2xl': '1.75rem', // 28px — page titles
  '3xl': '2.25rem', // 36px — landing / empty states
  '4xl': '2.75rem', // 44px — reserved for marketing surfaces
} as const;

export const fontWeight = {
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

export const lineHeight = {
  tight: 1.15,
  snug: 1.35,
  normal: 1.5,
  relaxed: 1.7,
} as const;

export const letterSpacing = {
  tight: '-0.01em',
  base: '0em',
  wide: '0.02em',
} as const;

export type FontSizeKey = keyof typeof fontSize;
export type FontWeightKey = keyof typeof fontWeight;
export type LineHeightKey = keyof typeof lineHeight;
