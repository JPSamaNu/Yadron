<script setup lang="ts">
  /**
   * Skeleton.vue — loading placeholder component (design §6.7, requirement 31.1).
   *
   * Renders a pulsing placeholder shape to indicate content is loading.
   * Shapes: text (rectangle), circle, rounded (rounded rectangle).
   *
   * Styling uses design tokens exclusively:
   *   - Background: --color-surface-muted (neutral shimmer base)
   *   - Border radius: --radius-md (text), --radius-full (circle), --radius-lg (rounded)
   *   - Animation: pulse using --motion-duration-slow + --motion-ease-in-out
   *
   * Accessibility:
   *   - aria-hidden="true" — purely decorative, screen readers skip it.
   *   - Respects prefers-reduced-motion: animation duration collapses to 0ms
   *     via the global token override in tokens/index.css.
   */
  import { computed } from 'vue';

  import type { SkeletonProps } from './types.js';

  const props = withDefaults(defineProps<SkeletonProps>(), {
    shape: 'text',
    width: undefined,
    height: undefined,
  });

  const classes = computed(() => ['skeleton', `skeleton--${props.shape}`]);

  const styles = computed(() => {
    const s: Record<string, string> = {};

    if (props.width) {
      s.width = props.width;
    }
    if (props.height) {
      s.height = props.height;
    }

    return s;
  });
</script>

<template>
  <div :class="classes" :style="styles" aria-hidden="true" />
</template>

<style scoped>
  .skeleton {
    display: block;
    background-color: var(--color-surface-muted);
    animation: skeleton-pulse 1.5s var(--motion-ease-in-out) infinite;
  }

  /* ── shapes ────────────────────────────────────────────────────────── */

  .skeleton--text {
    width: 100%;
    height: 1rem;
    border-radius: var(--radius-md);
  }

  .skeleton--circle {
    width: 2.5rem;
    height: 2.5rem;
    border-radius: var(--radius-full);
  }

  .skeleton--rounded {
    width: 100%;
    height: 4rem;
    border-radius: var(--radius-lg);
  }

  /* ── pulse animation ───────────────────────────────────────────────── */

  @keyframes skeleton-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.4;
    }
  }

  /* ── reduced motion ────────────────────────────────────────────────── */

  @media (prefers-reduced-motion: reduce) {
    .skeleton {
      animation: none;
    }
  }
</style>
