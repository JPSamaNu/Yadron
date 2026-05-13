/**
 * Color tokens — Yadron design system.
 *
 * Three layers (design §6.8):
 *   1. Global tokens — raw palette values (hex literals live here ONLY).
 *   2. Alias tokens — semantic roles (`surface.base`, `text.primary`, …) resolved per theme.
 *   3. Component tokens — per-component overrides (scaffolded in `component.ts`).
 *
 * Primary color is Yadron Persimmon; `primary.500 = #F25A1C` is the brand anchor
 * (design §6.2). Dark mode flips neutrals and shifts primary to 400 for AA contrast.
 *
 * See `index.css` for the CSS custom property emission that mirrors this file.
 */

/* ──────────────────────────── global (palettes) ───────────────────────────── */

export const primary = {
  50: '#FFF4ED',
  100: '#FFE6D5',
  200: '#FFC9AA',
  300: '#FFA273',
  400: '#FF7A3B',
  500: '#F25A1C', // brand anchor — Yadron Persimmon
  600: '#D94812',
  700: '#B43711',
  800: '#8F2B14',
  900: '#6E2412',
} as const;

export const neutral = {
  0: '#FFFFFF',
  50: '#FAF7F5',
  100: '#F2EDE9',
  200: '#E5DDD6',
  300: '#CFC4BA',
  400: '#A99C91',
  500: '#7D7167',
  600: '#5A5048',
  700: '#3F3832',
  800: '#262220',
  900: '#14110F',
} as const;

export const success = {
  50: '#F0FDF4',
  100: '#DCFCE7',
  200: '#BBF7D0',
  300: '#86EFAC',
  400: '#4ADE80',
  500: '#16A34A', // WCAG AA on white
  600: '#15803D',
  700: '#166534',
  800: '#14532D',
  900: '#052E16',
} as const;

export const warning = {
  50: '#FFFBEB',
  100: '#FEF3C7',
  200: '#FDE68A',
  300: '#FCD34D',
  400: '#FBBF24',
  500: '#D97706', // amber — distinct from primary
  600: '#B45309',
  700: '#92400E',
  800: '#78350F',
  900: '#451A03',
} as const;

export const error = {
  50: '#FEF2F2',
  100: '#FEE2E2',
  200: '#FECACA',
  300: '#FCA5A5',
  400: '#F87171',
  500: '#DC2626',
  600: '#B91C1C',
  700: '#991B1B',
  800: '#7F1D1D',
  900: '#450A0A',
} as const;

export const info = {
  50: '#F0F9FF',
  100: '#E0F2FE',
  200: '#BAE6FD',
  300: '#7DD3FC',
  400: '#38BDF8',
  500: '#0369A1', // deep teal-blue — used SPARINGLY
  600: '#075985',
  700: '#0C4A6E',
  800: '#0B3C5D',
  900: '#082F49',
} as const;

/** Global palette — the only file that declares raw hex literals. */
export const palette = {
  primary,
  neutral,
  success,
  warning,
  error,
  info,
} as const;

/* ─────────────────────────── alias (semantic roles) ───────────────────────── */

/**
 * Alias tokens reference global tokens by CSS custom-property name
 * (`var(--color-primary-500)`) so components consuming `colorAliasLight`
 * or `colorAliasDark` resolve against whichever theme is active at runtime.
 * Keeping both maps as separate `const`s gives us static types
 * (`keyof typeof colorAliasLight`) for downstream consumers.
 */

export const colorAliasLight = {
  // surfaces
  'surface.base': 'var(--color-neutral-0)',
  'surface.subtle': 'var(--color-neutral-50)',
  'surface.muted': 'var(--color-neutral-100)',
  'surface.inverse': 'var(--color-neutral-900)',
  // text
  'text.primary': 'var(--color-neutral-900)',
  'text.muted': 'var(--color-neutral-500)',
  'text.onBrand': 'var(--color-neutral-0)',
  'text.onInverse': 'var(--color-neutral-0)',
  // borders
  'border.subtle': 'var(--color-neutral-200)',
  'border.strong': 'var(--color-neutral-300)',
  // action
  'action.primary.bg': 'var(--color-primary-500)',
  'action.primary.bgHover': 'var(--color-primary-600)',
  'action.primary.bgActive': 'var(--color-primary-700)',
  'action.primary.text': 'var(--color-neutral-0)',
  'action.destructive.bg': 'var(--color-error-500)',
  'action.destructive.bgHover': 'var(--color-error-600)',
  'action.destructive.text': 'var(--color-neutral-0)',
  // feedback
  'feedback.success.bg': 'var(--color-success-100)',
  'feedback.success.fg': 'var(--color-success-500)',
  'feedback.warning.bg': 'var(--color-warning-100)',
  'feedback.warning.fg': 'var(--color-warning-500)',
  'feedback.error.bg': 'var(--color-error-100)',
  'feedback.error.fg': 'var(--color-error-500)',
  'feedback.info.bg': 'var(--color-info-100)',
  'feedback.info.fg': 'var(--color-info-500)',
  // focus
  'focus.ring': 'var(--color-primary-500)',
} as const;

export const colorAliasDark = {
  // surfaces — neutrals flip
  'surface.base': 'var(--color-neutral-900)',
  'surface.subtle': 'var(--color-neutral-800)',
  'surface.muted': 'var(--color-neutral-700)',
  'surface.inverse': 'var(--color-neutral-0)',
  // text
  'text.primary': 'var(--color-neutral-50)',
  'text.muted': 'var(--color-neutral-300)',
  'text.onBrand': 'var(--color-neutral-0)',
  'text.onInverse': 'var(--color-neutral-900)',
  // borders
  'border.subtle': 'var(--color-neutral-700)',
  'border.strong': 'var(--color-neutral-600)',
  // action — primary shifts to 400 for AA contrast on dark surfaces
  'action.primary.bg': 'var(--color-primary-400)',
  'action.primary.bgHover': 'var(--color-primary-300)',
  'action.primary.bgActive': 'var(--color-primary-500)',
  'action.primary.text': 'var(--color-neutral-900)',
  'action.destructive.bg': 'var(--color-error-500)',
  'action.destructive.bgHover': 'var(--color-error-400)',
  'action.destructive.text': 'var(--color-neutral-0)',
  // feedback
  'feedback.success.bg': 'var(--color-success-900)',
  'feedback.success.fg': 'var(--color-success-400)',
  'feedback.warning.bg': 'var(--color-warning-900)',
  'feedback.warning.fg': 'var(--color-warning-400)',
  'feedback.error.bg': 'var(--color-error-900)',
  'feedback.error.fg': 'var(--color-error-400)',
  'feedback.info.bg': 'var(--color-info-900)',
  'feedback.info.fg': 'var(--color-info-400)',
  // focus
  'focus.ring': 'var(--color-primary-400)',
} as const;

export type ColorAliasKey = keyof typeof colorAliasLight;
