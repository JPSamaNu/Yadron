<script setup lang="ts">
/**
 * Table.vue — Semantic HTML table wrapper (design §6.7, req 31.1).
 *
 * Provides a responsive horizontal scroll container around a native
 * `<table>` element. Content is composed via named slots (`header`,
 * `default` for body, `footer`) so consumers retain full control over
 * column definitions and cell rendering.
 *
 * Features:
 *  - Striped rows (alternating background via CSS `:nth-child`).
 *  - Hover highlight on rows.
 *  - Compact / comfortable density (controls cell padding).
 *  - Responsive horizontal scroll wrapper with `tabindex="0"` and
 *    `role="region"` so keyboard users can scroll overflowed tables.
 *  - Sticky header (`<thead>`) for scrollable content.
 *  - All styling via design tokens exclusively — no raw hex or px.
 *
 * Accessibility:
 *  - Native `<table>`, `<thead>`, `<tbody>`, `<tfoot>` semantics.
 *  - Optional `<caption>` via the `caption` prop.
 *  - Scroll container is keyboard-focusable with `aria-label`.
 */
import { computed } from 'vue';

import type { TableDensity } from './types.js';

interface Props {
  density?: TableDensity;
  striped?: boolean;
  hoverable?: boolean;
  caption?: string;
}

const props = withDefaults(defineProps<Props>(), {
  density: 'comfortable',
  striped: false,
  hoverable: false,
  caption: undefined,
});

const classes = computed(() => [
  'y-table',
  `y-table--${props.density}`,
  {
    'y-table--striped': props.striped,
    'y-table--hoverable': props.hoverable,
  },
]);
</script>

<template>
  <div
    class="y-table-wrapper"
    role="region"
    tabindex="0"
    aria-label="Scrollable table"
    data-testid="y-table-wrapper"
  >
    <table
      :class="classes"
      :data-density="density"
      :data-striped="striped || undefined"
      :data-hoverable="hoverable || undefined"
    >
      <caption v-if="caption" class="y-table__caption">
        {{ caption }}
      </caption>
      <thead v-if="$slots.header" class="y-table__head">
        <slot name="header" />
      </thead>
      <tbody class="y-table__body">
        <slot />
      </tbody>
      <tfoot v-if="$slots.footer" class="y-table__foot">
        <slot name="footer" />
      </tfoot>
    </table>
  </div>
</template>

<style scoped>
/* ─────────────────────── Scroll wrapper ─────────────────────── */

.y-table-wrapper {
  overflow-x: auto;
  border-radius: var(--radius-md);
  border: 0.0625rem solid var(--color-border-default);
}

.y-table-wrapper:focus-visible {
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: 0.125rem;
}

/* ─────────────────────── Table base ─────────────────────────── */

.y-table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text-primary);
}

.y-table__caption {
  padding: var(--space-3);
  font-weight: var(--font-weight-medium);
  text-align: left;
  color: var(--color-text-secondary);
  caption-side: top;
}

/* ─────────────────────── Head (sticky) ──────────────────────── */

.y-table__head {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--color-surface-muted);
}

.y-table__head :deep(th) {
  text-align: left;
  font-weight: var(--font-weight-semibold);
  color: var(--color-text-secondary);
  border-bottom: 0.0625rem solid var(--color-border-default);
  white-space: nowrap;
}

/* ─────────────────────── Body ───────────────────────────────── */

.y-table__body :deep(td) {
  border-bottom: 0.0625rem solid var(--color-border-subtle);
}

/* ─────────────────────── Footer ─────────────────────────────── */

.y-table__foot {
  background: var(--color-surface-muted);
}

.y-table__foot :deep(td),
.y-table__foot :deep(th) {
  font-weight: var(--font-weight-medium);
  border-top: 0.0625rem solid var(--color-border-default);
}

/* ─────────────────────── Density ────────────────────────────── */

.y-table--comfortable :deep(th),
.y-table--comfortable :deep(td) {
  padding: var(--space-3) var(--space-4);
}

.y-table--compact :deep(th),
.y-table--compact :deep(td) {
  padding: var(--space-2) var(--space-3);
}

/* ─────────────────────── Striped ────────────────────────────── */

.y-table--striped .y-table__body :deep(tr:nth-child(even)) {
  background: var(--color-surface-subtle);
}

/* ─────────────────────── Hoverable ──────────────────────────── */

.y-table--hoverable .y-table__body :deep(tr:hover) {
  background: var(--color-surface-muted);
  transition: background var(--motion-duration-fast) var(--motion-ease-standard);
}
</style>
