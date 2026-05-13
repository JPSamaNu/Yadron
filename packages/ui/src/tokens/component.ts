/**
 * Component tokens — layer 3 of the three-layer model (design §6.8).
 *
 * Each component token composes from alias tokens (never directly from the
 * global palette) so theming stays consistent and single-source-of-truth.
 * This file scaffolds the maps; concrete component tasks (11.4+) fill them in.
 *
 * Example shape (fully populated):
 *
 *   button: {
 *     primary: {
 *       bg: 'var(--color-action-primary-bg)',
 *       bgHover: 'var(--color-action-primary-bg-hover)',
 *       text: 'var(--color-action-primary-text)',
 *       radius: 'var(--radius-md)',
 *       paddingX: 'var(--space-4)',
 *       paddingY: 'var(--space-2)',
 *     },
 *   }
 */

export const buttonTokens = {
  primary: {
    bg: 'var(--color-action-primary-bg)',
    bgHover: 'var(--color-action-primary-bg-hover)',
    bgActive: 'var(--color-action-primary-bg-active)',
    text: 'var(--color-action-primary-text)',
    radius: 'var(--radius-md)',
  },
  // secondary, tertiary, ghost, destructive scaffolds landed in task 11.4.
} as const;

export const inputTokens = {
  base: {
    bg: 'var(--color-surface-base)',
    border: 'var(--color-border-subtle)',
    borderFocus: 'var(--color-focus-ring)',
    text: 'var(--color-text-primary)',
    placeholder: 'var(--color-text-muted)',
    radius: 'var(--radius-md)',
  },
} as const;

export const cardTokens = {
  base: {
    bg: 'var(--color-surface-base)',
    border: 'var(--color-border-subtle)',
    radius: 'var(--radius-lg)',
    shadow: 'var(--shadow-xs)',
  },
} as const;

export const componentTokens = {
  button: buttonTokens,
  input: inputTokens,
  card: cardTokens,
} as const;

export type ComponentTokenName = keyof typeof componentTokens;
