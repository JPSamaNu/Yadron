/**
 * Elevation (shadow) tokens (design §6.4).
 *
 * Use sparingly:
 *   - Cards: `sm` (was `xs` in design; `xs` kept as alias in CSS).
 *   - Dropdowns: `md`.
 *   - Modals / drawers: `lg`.
 *   - Never `lg` inline in page content.
 *
 * Shadow color is a warm-tinted near-black (`rgba(20, 17, 15, …)`) drawn from
 * `neutral.900` to harmonize with the Persimmon palette.
 */

export const elevation = {
  none: 'none',
  xs: '0 1px 2px rgba(20, 17, 15, 0.04)',
  sm: '0 2px 4px rgba(20, 17, 15, 0.06), 0 1px 2px rgba(20, 17, 15, 0.04)',
  md: '0 4px 8px rgba(20, 17, 15, 0.08), 0 2px 4px rgba(20, 17, 15, 0.04)',
  lg: '0 12px 24px rgba(20, 17, 15, 0.10), 0 4px 8px rgba(20, 17, 15, 0.06)',
  xl: '0 20px 40px rgba(20, 17, 15, 0.12), 0 8px 16px rgba(20, 17, 15, 0.08)',
  '2xl': '0 32px 64px rgba(20, 17, 15, 0.18), 0 12px 24px rgba(20, 17, 15, 0.10)',
} as const;

export type ElevationKey = keyof typeof elevation;
