/**
 * Motion tokens — durations + easings (design §6.5).
 *
 * - `fast` (120ms) — hover / focus color transitions.
 * - `base` (200ms) — default state-change (fade+translate 4px).
 * - `slow` (320ms) — larger reveals (drawer, modal).
 *
 * `prefers-reduced-motion` disables all non-essential motion (wired in `index.css`).
 */

export const duration = {
  instant: '0ms',
  fast: '120ms',
  base: '200ms',
  slow: '320ms',
} as const;

export const easing = {
  /** General-purpose ease-out for most state changes. */
  standard: 'cubic-bezier(0.16, 1, 0.3, 1)',
  /** Enter motion — slightly sharper deceleration. */
  enter: 'cubic-bezier(0, 0, 0.2, 1)',
  /** Exit motion — sharper acceleration. */
  exit: 'cubic-bezier(0.4, 0, 1, 1)',
  /** Symmetric ease-in-out for loops / indeterminate animations. */
  inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
} as const;

export type DurationKey = keyof typeof duration;
export type EasingKey = keyof typeof easing;
