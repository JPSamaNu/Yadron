<script setup lang="ts">
/**
 * Pagination.vue — Page navigation component (design §6, task 11.24).
 *
 * Renders a `<nav aria-label="Pagination">` containing Previous/Next
 * buttons and numbered page buttons with ellipsis for truncated ranges.
 *
 * Notable behaviors:
 *
 *  - Previous button is disabled on page 1.
 *  - Next button is disabled on the last page.
 *  - Current page button has `aria-current="page"`.
 *  - Ellipsis (`…`) is rendered when pages are truncated.
 *  - Uses design tokens exclusively (--space-*, --color-*, --radius-*,
 *    --font-*, --motion-*).
 *  - Icons routed through the `Icon` wrapper (req 31.5).
 */
import { computed } from 'vue';

import { Icon } from '../Icon/index.js';

import type { PaginationProps } from './types.js';

const props = withDefaults(defineProps<PaginationProps>(), {
  siblingCount: 1,
});

const emit = defineEmits<{
  (e: 'update:modelValue', page: number): void;
}>();

const isFirstPage = computed(() => props.modelValue <= 1);
const isLastPage = computed(() => props.modelValue >= props.totalPages);

/**
 * Builds the page range array including ellipsis markers.
 *
 * Strategy:
 * - Always show first and last page.
 * - Show `siblingCount` pages on each side of the current page.
 * - Insert ellipsis ('…') where pages are skipped.
 */
const pages = computed<(number | '…')[]>(() => {
  const total = props.totalPages;
  const current = props.modelValue;
  const siblings = props.siblingCount;

  // If total pages fit without ellipsis (threshold: first + last + siblings*2 + current + 2 ellipsis slots)
  if (total <= siblings * 2 + 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const leftSiblingIndex = Math.max(current - siblings, 1);
  const rightSiblingIndex = Math.min(current + siblings, total);

  const showLeftEllipsis = leftSiblingIndex > 2;
  const showRightEllipsis = rightSiblingIndex < total - 1;

  const result: (number | '…')[] = [];

  // Always show first page
  result.push(1);

  if (showLeftEllipsis) {
    result.push('…');
  } else {
    // Fill pages between 1 and leftSiblingIndex
    for (let i = 2; i < leftSiblingIndex; i++) {
      result.push(i);
    }
  }

  // Sibling pages + current
  for (let i = leftSiblingIndex; i <= rightSiblingIndex; i++) {
    if (i !== 1 && i !== total) {
      result.push(i);
    }
  }

  if (showRightEllipsis) {
    result.push('…');
  } else {
    // Fill pages between rightSiblingIndex and total
    for (let i = rightSiblingIndex + 1; i < total; i++) {
      result.push(i);
    }
  }

  // Always show last page
  if (total > 1) {
    result.push(total);
  }

  return result;
});

function goToPage(page: number): void {
  if (page < 1 || page > props.totalPages || page === props.modelValue) return;
  emit('update:modelValue', page);
}

function goPrev(): void {
  if (!isFirstPage.value) {
    goToPage(props.modelValue - 1);
  }
}

function goNext(): void {
  if (!isLastPage.value) {
    goToPage(props.modelValue + 1);
  }
}
</script>

<template>
  <nav aria-label="Pagination" class="y-pagination">
    <button
      type="button"
      class="y-pagination__btn y-pagination__btn--prev"
      :disabled="isFirstPage"
      :aria-disabled="isFirstPage ? 'true' : undefined"
      aria-label="Previous page"
      data-testid="y-pagination-prev"
      @click="goPrev"
    >
      <Icon name="ChevronLeft" size="sm" />
    </button>

    <template v-for="(page, idx) in pages" :key="`${page}-${idx}`">
      <span
        v-if="page === '…'"
        class="y-pagination__ellipsis"
        data-testid="y-pagination-ellipsis"
      >
        …
      </span>
      <button
        v-else
        type="button"
        class="y-pagination__btn y-pagination__btn--page"
        :class="{ 'y-pagination__btn--active': page === modelValue }"
        :aria-current="page === modelValue ? 'page' : undefined"
        :aria-label="`Page ${page}`"
        :data-testid="`y-pagination-page-${page}`"
        @click="goToPage(page)"
      >
        {{ page }}
      </button>
    </template>

    <button
      type="button"
      class="y-pagination__btn y-pagination__btn--next"
      :disabled="isLastPage"
      :aria-disabled="isLastPage ? 'true' : undefined"
      aria-label="Next page"
      data-testid="y-pagination-next"
      @click="goNext"
    >
      <Icon name="ChevronRight" size="sm" />
    </button>
  </nav>
</template>

<style scoped>
.y-pagination {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.y-pagination__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2rem;
  height: 2rem;
  padding: var(--space-1) var(--space-2);
  margin: 0;
  border: 0.0625rem solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  line-height: var(--line-height-snug);
  cursor: pointer;
  user-select: none;
  transition:
    background var(--motion-duration-fast) var(--motion-ease-standard),
    color var(--motion-duration-fast) var(--motion-ease-standard),
    border-color var(--motion-duration-fast) var(--motion-ease-standard);
}

.y-pagination__btn:hover:not(:disabled) {
  background: var(--color-surface-muted);
}

.y-pagination__btn:focus-visible {
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: 0.125rem;
}

.y-pagination__btn:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.y-pagination__btn--active {
  background: var(--color-action-primary-bg);
  color: var(--color-action-primary-text);
  border-color: var(--color-action-primary-bg);
}

.y-pagination__btn--active:hover:not(:disabled) {
  background: var(--color-action-primary-bg-hover);
  border-color: var(--color-action-primary-bg-hover);
}

.y-pagination__ellipsis {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2rem;
  height: 2rem;
  color: var(--color-text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  user-select: none;
}
</style>
