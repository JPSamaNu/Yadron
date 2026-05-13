/**
 * Border-radius tokens (design §6.4).
 *
 * Usage convention:
 *   - `sm` — chips, tags, inputs
 *   - `md` — buttons, cards
 *   - `lg` — modals, drawers
 *   - `full` — pills, avatars
 */

export const radius = {
  none: '0',
  sm: '0.125rem', // 2px
  md: '0.25rem', // 4px
  lg: '0.5rem', // 8px
  xl: '0.75rem', // 12px
  '2xl': '1rem', // 16px
  full: '9999px',
} as const;

export type RadiusKey = keyof typeof radius;
