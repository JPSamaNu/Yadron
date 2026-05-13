<script setup lang="ts">
  /**
   * Card.vue — container surface component (design §6.7, requirement 31.1).
   *
   * A semantic wrapper that provides:
   *   - optional header slot (top section with bottom border)
   *   - default (body) slot
   *   - optional footer slot (bottom section with top border)
   *
   * Styling is anchored entirely on the token layer:
   *   - `--space-*` for padding scale
   *   - `--color-border` for border
   *   - `--color-bg` for background (no colored surfaces per §6.2)
   *   - `--radius-*` for corner rounding
   *   - `--shadow-*` for elevation
   *
   * No nested Cards allowed by convention (lint warning, not runtime).
   */
  import { computed, useSlots } from 'vue';

  import type { CardProps } from './types.js';

  const props = withDefaults(defineProps<CardProps>(), {
    padding: 'md',
    border: true,
    shadow: 'none',
  });

  const slots = useSlots();

  const classes = computed(() => [
    'card',
    `card--padding-${props.padding}`,
    props.border && 'card--border',
    props.shadow !== 'none' && `card--shadow-${props.shadow}`,
  ]);

  const hasHeader = computed(() => !!slots.header);
  const hasFooter = computed(() => !!slots.footer);
</script>

<template>
  <div :class="classes">
    <div v-if="hasHeader" class="card__header">
      <slot name="header" />
    </div>
    <div class="card__body">
      <slot />
    </div>
    <div v-if="hasFooter" class="card__footer">
      <slot name="footer" />
    </div>
  </div>
</template>

<style scoped>
  .card {
    background-color: var(--color-bg);
    border-radius: var(--radius-lg);
    overflow: hidden;
  }

  /* ── border ────────────────────────────────────────────────────────── */

  .card--border {
    border: 1px solid var(--color-border);
  }

  /* ── shadow ────────────────────────────────────────────────────────── */

  .card--shadow-sm {
    box-shadow: var(--shadow-sm);
  }

  .card--shadow-md {
    box-shadow: var(--shadow-md);
  }

  /* ── padding scale ─────────────────────────────────────────────────── */

  .card--padding-none > .card__header,
  .card--padding-none > .card__body,
  .card--padding-none > .card__footer {
    padding: 0;
  }

  .card--padding-sm > .card__header,
  .card--padding-sm > .card__body,
  .card--padding-sm > .card__footer {
    padding: var(--space-3);
  }

  .card--padding-md > .card__header,
  .card--padding-md > .card__body,
  .card--padding-md > .card__footer {
    padding: var(--space-4);
  }

  .card--padding-lg > .card__header,
  .card--padding-lg > .card__body,
  .card--padding-lg > .card__footer {
    padding: var(--space-6);
  }

  /* ── header / footer separators ────────────────────────────────────── */

  .card__header {
    border-bottom: 1px solid var(--color-border);
  }

  .card__footer {
    border-top: 1px solid var(--color-border);
  }
</style>
