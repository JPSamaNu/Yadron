/**
 * Spacing tokens — 4px base scale (design §6.4).
 *
 * Numeric keys double as step multipliers; `space[4]` = 16px is the component
 * default padding per design. Non-linear jumps above 6 (no 7, 9, 11, …) are
 * intentional — they discourage custom sizes and keep layout rhythm consistent.
 */

export const spacing = {
  0: '0',
  1: '0.25rem', // 4px
  2: '0.5rem', // 8px
  3: '0.75rem', // 12px
  4: '1rem', // 16px — component default padding
  5: '1.25rem', // 20px
  6: '1.5rem', // 24px
  8: '2rem', // 32px
  10: '2.5rem', // 40px
  12: '3rem', // 48px
  16: '4rem', // 64px
  20: '5rem', // 80px
  24: '6rem', // 96px
  32: '8rem', // 128px
} as const;

export type SpacingKey = keyof typeof spacing;
