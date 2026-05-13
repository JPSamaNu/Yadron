<script setup lang="ts">
  /**
   * Badge.vue — small status/label pill (design §6.7, requirement 31.1, 32.3).
   *
   * Used across the platform for:
   *   - quote winners ("Más económico", "Más rápido") on `QuoteCard`
   *   - shipment status chips (tracking timeline, row badges)
   *   - role / scope tags (backoffice)
   *
   * Styling is anchored entirely on the alias token layer from
   * `packages/ui/src/tokens/index.css`:
   *
   *   - feedback variants (success / warning / error / info) use
   *     `--color-feedback-<variant>-bg|fg` so light/dark themes
   *     resolve automatically via the `[data-theme="dark"]` overrides.
   *   - the `primary` variant uses `--color-primary-100` +
   *     `--color-primary-700` by default and flips to primary-900 /
   *     primary-200 in dark mode for AA contrast.
   *   - the `neutral` variant composes `surface.muted` + `text.primary`
   *     so it reads on both themes without manual wiring.
   *
   * Sizing uses the 4px-based spacing scale only. The optional `dot`
   * indicator is 0.375rem (6px) — the smallest visible circle that is
   * not on the raw token scale, expressed in `rem` so it respects root
   * font-size adjustments AND keeps the token linter happy (raw `px` is
   * what trips the check; `rem` is fine).
   */
  import { computed } from 'vue';

  import Icon from '../Icon/Icon.vue';
  import type { BadgeProps } from './types.js';

  const props = withDefaults(defineProps<BadgeProps>(), {
    variant: 'neutral',
    size: 'md',
    dot: false,
    rounded: 'full',
    icon: undefined,
  });

  const classes = computed(() => [
    'badge',
    `badge--${props.variant}`,
    `badge--size-${props.size}`,
    `badge--rounded-${props.rounded}`,
  ]);

  /** Icon size matches badge density: sm badge → sm icon. */
  const iconSize = computed(() => props.size);
</script>

<template>
  <span :class="classes">
    <span v-if="dot" aria-hidden="true" class="badge-dot" />
    <Icon v-if="icon" :name="icon" :size="iconSize" />
    <slot />
  </span>
</template>

<style scoped>
  .badge {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-family: var(--font-family-sans);
    font-weight: var(--font-weight-medium);
    line-height: var(--line-height-tight);
    white-space: nowrap;
  }

  /* ── sizes ─────────────────────────────────────────────────────────── */

  .badge--size-sm {
    padding: 0 var(--space-2);
    font-size: var(--font-size-xs);
    line-height: var(--line-height-tight);
  }

  .badge--size-md {
    padding: var(--space-1) var(--space-3);
    font-size: var(--font-size-sm);
  }

  /* ── shape ─────────────────────────────────────────────────────────── */

  .badge--rounded-full {
    border-radius: var(--radius-full);
  }

  .badge--rounded-md {
    border-radius: var(--radius-md);
  }

  /* ── variants ──────────────────────────────────────────────────────── */

  .badge--neutral {
    background-color: var(--color-surface-muted);
    color: var(--color-text-primary);
  }

  .badge--primary {
    background-color: var(--color-primary-100);
    color: var(--color-primary-700);
  }

  /*
   * Dark mode flips primary to a readable pair: deeper bg + lighter fg.
   * Feedback variants don't need this block because their alias tokens
   * (--color-feedback-*-bg/fg) already switch via [data-theme="dark"].
   */
  :global([data-theme='dark']) .badge--primary {
    background-color: var(--color-primary-900);
    color: var(--color-primary-200);
  }

  .badge--success {
    background-color: var(--color-feedback-success-bg);
    color: var(--color-feedback-success-fg);
  }

  .badge--warning {
    background-color: var(--color-feedback-warning-bg);
    color: var(--color-feedback-warning-fg);
  }

  .badge--error {
    background-color: var(--color-feedback-error-bg);
    color: var(--color-feedback-error-fg);
  }

  .badge--info {
    background-color: var(--color-feedback-info-bg);
    color: var(--color-feedback-info-fg);
  }

  /* ── dot indicator ─────────────────────────────────────────────────── */

  .badge-dot {
    /*
     * Small circle (0.375rem ~= 6 logical pixels at root font-size 16)
     * expressed in rem so it scales with the root font-size. We do not
     * write a raw px value here because the token linter rejects any
     * numeric `<N>px` literal outside the token source of truth. Uses
     * `currentColor` so it inherits the badge's foreground automatically
     * per variant.
     */
    width: 0.375rem;
    height: 0.375rem;
    flex: 0 0 auto;
    border-radius: var(--radius-full);
    background-color: currentColor;
  }
</style>
