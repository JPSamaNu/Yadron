<script setup lang="ts">
  /**
   * Progress.vue — linear progress bar (design §6.7, requirement 31.1).
   *
   * Used across the platform for:
   *   - File upload progress
   *   - CFDI generation progress
   *   - Carrier fanout indicator (indeterminate)
   *
   * Styling is anchored entirely on the alias token layer:
   *   - Track background: --color-surface-muted
   *   - Fill color: variant-driven (default → primary, success/warning/error → feedback tokens)
   *   - Border radius: --radius-full (pill shape)
   *   - Animation: indeterminate stripe uses --motion-duration-slow + --motion-ease-in-out
   *
   * Accessibility:
   *   - role="progressbar" with aria-valuenow, aria-valuemin, aria-valuemax
   *   - Indeterminate mode omits aria-valuenow (per WAI-ARIA spec)
   *   - Respects prefers-reduced-motion: indeterminate animation disabled
   */
  import { computed } from 'vue';

  import type { ProgressProps } from './types.js';

  const props = withDefaults(defineProps<ProgressProps>(), {
    value: undefined,
    max: 100,
    variant: 'default',
    size: 'md',
    label: false,
  });

  /** Whether the progress bar is in indeterminate mode. */
  const isIndeterminate = computed(
    () => props.value === undefined || props.value === null,
  );

  /** Clamped percentage (0–100). Only meaningful in determinate mode. */
  const percentage = computed(() => {
    if (isIndeterminate.value) return 0;
    const max = props.max > 0 ? props.max : 100;
    const clamped = Math.min(Math.max(0, props.value as number), max);
    return Math.round((clamped / max) * 100);
  });

  /** CSS classes for the root element. */
  const rootClasses = computed(() => [
    'progress',
    `progress--${props.variant}`,
    `progress--size-${props.size}`,
    { 'progress--indeterminate': isIndeterminate.value },
  ]);

  /** Inline style for the fill bar width (determinate only). */
  const fillStyle = computed(() => {
    if (isIndeterminate.value) return {};
    return { width: `${percentage.value}%` };
  });

  /** Label text shown when `label` prop is true and determinate. */
  const labelText = computed(() => `${percentage.value}%`);
</script>

<template>
  <div class="progress-wrapper">
    <div
      :class="rootClasses"
      role="progressbar"
      :aria-valuenow="isIndeterminate ? undefined : percentage"
      :aria-valuemin="0"
      :aria-valuemax="100"
    >
      <div class="progress-fill" :style="fillStyle" />
    </div>
    <span
      v-if="label && !isIndeterminate"
      class="progress-label"
    >
      {{ labelText }}
    </span>
  </div>
</template>

<style scoped>
  .progress-wrapper {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .progress {
    flex: 1;
    overflow: hidden;
    background-color: var(--color-surface-muted);
    border-radius: var(--radius-full);
  }

  /* ── sizes ─────────────────────────────────────────────────────────── */

  .progress--size-sm {
    height: var(--space-1);
  }

  .progress--size-md {
    height: var(--space-2);
  }

  .progress--size-lg {
    height: var(--space-3);
  }

  /* ── fill bar ──────────────────────────────────────────────────────── */

  .progress-fill {
    height: 100%;
    border-radius: var(--radius-full);
    transition: width var(--motion-duration-base) var(--motion-ease-out);
  }

  /* ── variants ──────────────────────────────────────────────────────── */

  .progress--default .progress-fill {
    background-color: var(--color-primary-500);
  }

  .progress--success .progress-fill {
    background-color: var(--color-feedback-success-fg);
  }

  .progress--warning .progress-fill {
    background-color: var(--color-feedback-warning-fg);
  }

  .progress--error .progress-fill {
    background-color: var(--color-feedback-error-fg);
  }

  /* ── indeterminate animation ───────────────────────────────────────── */

  .progress--indeterminate .progress-fill {
    width: 40%;
    animation: progress-indeterminate 1.5s var(--motion-ease-in-out) infinite;
  }

  @keyframes progress-indeterminate {
    0% {
      transform: translateX(-100%);
    }
    100% {
      transform: translateX(250%);
    }
  }

  /* ── reduced motion ────────────────────────────────────────────────── */

  @media (prefers-reduced-motion: reduce) {
    .progress--indeterminate .progress-fill {
      animation: none;
      width: 100%;
      opacity: 0.5;
    }

    .progress-fill {
      transition: none;
    }
  }

  /* ── label ─────────────────────────────────────────────────────────── */

  .progress-label {
    font-family: var(--font-family-sans);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    color: var(--color-text-muted);
    white-space: nowrap;
    min-width: 2.5em;
    text-align: right;
  }
</style>
