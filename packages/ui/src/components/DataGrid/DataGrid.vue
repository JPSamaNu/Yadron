<script setup lang="ts">
/**
 * DataGrid.vue — Virtualized data grid for large datasets (design §6.7, req 31.1).
 *
 * Centerpiece of the backoffice. Handles 10k+ rows smoothly via
 * row virtualization powered by @tanstack/vue-virtual.
 *
 * Features:
 *  - Column definitions via props (key, header, width, sortable, align).
 *  - Row virtualization — only visible rows are rendered in the DOM.
 *  - Sortable columns with sort indicator icons.
 *  - Row selection (single/multi) with checkboxes.
 *  - Sticky header that stays visible during scroll.
 *  - Loading state with skeleton rows.
 *  - Empty state slot for custom empty content.
 *  - Uses design tokens exclusively — no raw hex or px.
 *
 * Accessibility:
 *  - role="grid" with proper aria-rowcount and aria-colcount.
 *  - aria-sort on sortable column headers.
 *  - Checkbox selection is keyboard-accessible.
 *  - Column headers use role="columnheader".
 */
import { computed, ref, toRef } from 'vue';
import { useVirtualizer } from '@tanstack/vue-virtual';

import type {
  DataGridColumn,
  SelectionMode,
  SortDirection,
  SortState,
} from './types.js';

interface Props {
  columns: DataGridColumn[];
  rows: Record<string, unknown>[];
  rowKey: string;
  rowHeight?: number;
  maxHeight?: number;
  selectionMode?: SelectionMode;
  selectedKeys?: Set<string>;
  loading?: boolean;
  skeletonRows?: number;
  stickyFirstColumn?: boolean;
  ariaLabel?: string;
}

const props = withDefaults(defineProps<Props>(), {
  rowHeight: 40,
  maxHeight: 600,
  selectionMode: 'none',
  selectedKeys: () => new Set<string>(),
  loading: false,
  skeletonRows: 10,
  stickyFirstColumn: false,
  ariaLabel: 'Data grid',
});

const emit = defineEmits<{
  sort: [state: SortState];
  'update:selectedKeys': [keys: Set<string>];
  rowClick: [row: Record<string, unknown>];
}>();

// ─── Sort state ─────────────────────────────────────────────────
const currentSort = ref<SortState>({ key: '', direction: null });

function handleSort(column: DataGridColumn) {
  if (!column.sortable) return;

  let direction: SortDirection;
  if (currentSort.value.key !== column.key) {
    direction = 'asc';
  } else if (currentSort.value.direction === 'asc') {
    direction = 'desc';
  } else {
    direction = null;
  }

  currentSort.value = { key: direction ? column.key : '', direction };
  emit('sort', currentSort.value);
}

function getAriaSortValue(column: DataGridColumn): string | undefined {
  if (!column.sortable) return undefined;
  if (currentSort.value.key !== column.key || !currentSort.value.direction) return 'none';
  return currentSort.value.direction === 'asc' ? 'ascending' : 'descending';
}

// ─── Selection ──────────────────────────────────────────────────
const hasSelection = computed(() => props.selectionMode !== 'none');

const allSelected = computed(() => {
  if (props.rows.length === 0) return false;
  return props.rows.every((row) => props.selectedKeys.has(String(row[props.rowKey])));
});

const someSelected = computed(() => {
  if (allSelected.value) return false;
  return props.rows.some((row) => props.selectedKeys.has(String(row[props.rowKey])));
});

function toggleRow(row: Record<string, unknown>) {
  const key = String(row[props.rowKey]);
  const newKeys = new Set(props.selectedKeys);

  if (props.selectionMode === 'single') {
    if (newKeys.has(key)) {
      newKeys.clear();
    } else {
      newKeys.clear();
      newKeys.add(key);
    }
  } else {
    if (newKeys.has(key)) {
      newKeys.delete(key);
    } else {
      newKeys.add(key);
    }
  }

  emit('update:selectedKeys', newKeys);
}

function toggleAll() {
  if (props.selectionMode !== 'multi') return;

  if (allSelected.value) {
    emit('update:selectedKeys', new Set<string>());
  } else {
    const allKeys = new Set(props.rows.map((row) => String(row[props.rowKey])));
    emit('update:selectedKeys', allKeys);
  }
}

function isRowSelected(row: Record<string, unknown>): boolean {
  return props.selectedKeys.has(String(row[props.rowKey]));
}

// ─── Virtualization ─────────────────────────────────────────────
const scrollContainerRef = ref<HTMLElement | null>(null);

const rowVirtualizer = useVirtualizer({
  count: computed(() => props.rows.length),
  getScrollElement: () => scrollContainerRef.value,
  estimateSize: () => props.rowHeight,
  overscan: 5,
});

const virtualRows = computed(() => rowVirtualizer.value.getVirtualItems());
const totalSize = computed(() => rowVirtualizer.value.getTotalSize());

// ─── Column widths ──────────────────────────────────────────────
const totalWidth = computed(() => {
  const colWidth = props.columns.reduce((sum, col) => sum + (col.width ?? 150), 0);
  const selectionWidth = hasSelection.value ? 48 : 0;
  return colWidth + selectionWidth;
});

// ─── Cell value helper ──────────────────────────────────────────
function getCellValue(row: Record<string, unknown>, column: DataGridColumn): string {
  const value = row[column.key];
  if (column.renderCell) return column.renderCell(value, row);
  if (value == null) return '';
  return String(value);
}
</script>

<template>
  <div
    class="y-datagrid"
    :data-loading="loading || undefined"
    data-testid="y-datagrid"
  >
    <!-- Scroll container for virtualization -->
    <div
      ref="scrollContainerRef"
      class="y-datagrid__scroll-container"
      :style="{ maxHeight: `${maxHeight}px` }"
      role="grid"
      :aria-label="ariaLabel"
      :aria-rowcount="rows.length + 1"
      :aria-colcount="columns.length + (hasSelection ? 1 : 0)"
      tabindex="0"
    >
      <!-- Sticky header -->
      <div
        class="y-datagrid__header"
        role="row"
        :style="{ width: `${totalWidth}px`, minWidth: '100%' }"
        aria-rowindex="1"
      >
        <!-- Selection header checkbox (multi only) -->
        <div
          v-if="hasSelection"
          class="y-datagrid__header-cell y-datagrid__header-cell--selection"
          role="columnheader"
        >
          <input
            v-if="selectionMode === 'multi'"
            type="checkbox"
            class="y-datagrid__checkbox"
            :checked="allSelected"
            :indeterminate="someSelected"
            aria-label="Select all rows"
            data-testid="y-datagrid-select-all"
            @change="toggleAll"
          />
        </div>

        <!-- Column headers -->
        <div
          v-for="column in columns"
          :key="column.key"
          class="y-datagrid__header-cell"
          :class="{
            'y-datagrid__header-cell--sortable': column.sortable,
            'y-datagrid__header-cell--sorted': currentSort.key === column.key && currentSort.direction,
            [`y-datagrid__header-cell--align-${column.align ?? 'left'}`]: true,
          }"
          :style="{ width: `${column.width ?? 150}px`, minWidth: `${column.minWidth ?? 80}px` }"
          :aria-sort="getAriaSortValue(column)"
          role="columnheader"
          :data-testid="`y-datagrid-header-${column.key}`"
          @click="handleSort(column)"
        >
          <span class="y-datagrid__header-text">{{ column.header }}</span>
          <span
            v-if="column.sortable"
            class="y-datagrid__sort-icon"
            aria-hidden="true"
          >
            <template v-if="currentSort.key === column.key && currentSort.direction === 'asc'">▲</template>
            <template v-else-if="currentSort.key === column.key && currentSort.direction === 'desc'">▼</template>
            <template v-else>⇅</template>
          </span>
        </div>
      </div>

      <!-- Loading state: skeleton rows -->
      <div
        v-if="loading"
        class="y-datagrid__body"
        role="rowgroup"
        :style="{ width: `${totalWidth}px`, minWidth: '100%' }"
      >
        <div
          v-for="i in skeletonRows"
          :key="`skeleton-${i}`"
          class="y-datagrid__row y-datagrid__row--skeleton"
          role="row"
          :style="{ height: `${rowHeight}px` }"
        >
          <div
            v-if="hasSelection"
            class="y-datagrid__cell y-datagrid__cell--selection"
            role="gridcell"
          >
            <div class="y-datagrid__skeleton-box y-datagrid__skeleton-box--checkbox" />
          </div>
          <div
            v-for="column in columns"
            :key="column.key"
            class="y-datagrid__cell"
            :style="{ width: `${column.width ?? 150}px`, minWidth: `${column.minWidth ?? 80}px` }"
            role="gridcell"
          >
            <div class="y-datagrid__skeleton-box" />
          </div>
        </div>
      </div>

      <!-- Empty state -->
      <div
        v-else-if="rows.length === 0"
        class="y-datagrid__empty"
        data-testid="y-datagrid-empty"
      >
        <slot name="empty">
          <p class="y-datagrid__empty-text">No hay datos disponibles</p>
        </slot>
      </div>

      <!-- Virtualized body -->
      <div
        v-else
        class="y-datagrid__body"
        role="rowgroup"
        :style="{
          height: `${totalSize}px`,
          width: `${totalWidth}px`,
          minWidth: '100%',
          position: 'relative',
        }"
      >
        <div
          v-for="virtualRow in virtualRows"
          :key="virtualRow.key"
          class="y-datagrid__row"
          :class="{ 'y-datagrid__row--selected': isRowSelected(rows[virtualRow.index]) }"
          role="row"
          :aria-rowindex="virtualRow.index + 2"
          :aria-selected="hasSelection ? isRowSelected(rows[virtualRow.index]) : undefined"
          :data-testid="`y-datagrid-row-${virtualRow.index}`"
          :style="{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: `${virtualRow.size}px`,
            transform: `translateY(${virtualRow.start}px)`,
          }"
          @click="emit('rowClick', rows[virtualRow.index])"
        >
          <!-- Selection checkbox -->
          <div
            v-if="hasSelection"
            class="y-datagrid__cell y-datagrid__cell--selection"
            role="gridcell"
          >
            <input
              type="checkbox"
              class="y-datagrid__checkbox"
              :checked="isRowSelected(rows[virtualRow.index])"
              :aria-label="`Select row ${virtualRow.index + 1}`"
              :data-testid="`y-datagrid-select-${virtualRow.index}`"
              @click.stop
              @change="toggleRow(rows[virtualRow.index])"
            />
          </div>

          <!-- Data cells -->
          <div
            v-for="column in columns"
            :key="column.key"
            class="y-datagrid__cell"
            :class="[`y-datagrid__cell--align-${column.align ?? 'left'}`]"
            :style="{ width: `${column.width ?? 150}px`, minWidth: `${column.minWidth ?? 80}px` }"
            role="gridcell"
          >
            {{ getCellValue(rows[virtualRow.index], column) }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* ─────────────────────── Container ──────────────────────────── */

.y-datagrid {
  border-radius: var(--radius-md);
  border: 0.0625rem solid var(--color-border-default);
  overflow: hidden;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text-primary);
}

/* ─────────────────────── Scroll container ───────────────────── */

.y-datagrid__scroll-container {
  overflow: auto;
  position: relative;
}

.y-datagrid__scroll-container:focus-visible {
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: -0.125rem;
}

/* ─────────────────────── Header ─────────────────────────────── */

.y-datagrid__header {
  display: flex;
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--color-surface-muted);
  border-bottom: 0.0625rem solid var(--color-border-default);
}

.y-datagrid__header-cell {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-3);
  font-weight: var(--font-weight-semibold);
  color: var(--color-text-secondary);
  white-space: nowrap;
  user-select: none;
  flex-shrink: 0;
}

.y-datagrid__header-cell--selection {
  width: 3rem;
  min-width: 3rem;
  justify-content: center;
}

.y-datagrid__header-cell--sortable {
  cursor: pointer;
}

.y-datagrid__header-cell--sortable:hover {
  background: var(--color-surface-subtle);
}

.y-datagrid__header-cell--sorted {
  color: var(--color-text-primary);
}

.y-datagrid__header-cell--align-left {
  justify-content: flex-start;
}

.y-datagrid__header-cell--align-center {
  justify-content: center;
}

.y-datagrid__header-cell--align-right {
  justify-content: flex-end;
}

.y-datagrid__header-text {
  overflow: hidden;
  text-overflow: ellipsis;
}

.y-datagrid__sort-icon {
  font-size: var(--font-size-xs);
  opacity: 0.5;
  transition: opacity var(--motion-duration-fast) var(--motion-ease-standard);
}

.y-datagrid__header-cell--sorted .y-datagrid__sort-icon {
  opacity: 1;
}

/* ─────────────────────── Body ───────────────────────────────── */

.y-datagrid__body {
  position: relative;
}

/* ─────────────────────── Row ────────────────────────────────── */

.y-datagrid__row {
  display: flex;
  align-items: center;
  border-bottom: 0.0625rem solid var(--color-border-subtle);
  transition: background var(--motion-duration-fast) var(--motion-ease-standard);
}

.y-datagrid__row:hover {
  background: var(--color-surface-muted);
}

.y-datagrid__row--selected {
  background: var(--color-surface-subtle);
}

.y-datagrid__row--selected:hover {
  background: var(--color-surface-muted);
}

.y-datagrid__row--skeleton {
  pointer-events: none;
}

/* ─────────────────────── Cell ───────────────────────────────── */

.y-datagrid__cell {
  display: flex;
  align-items: center;
  padding: var(--space-2) var(--space-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex-shrink: 0;
}

.y-datagrid__cell--selection {
  width: 3rem;
  min-width: 3rem;
  justify-content: center;
}

.y-datagrid__cell--align-left {
  justify-content: flex-start;
}

.y-datagrid__cell--align-center {
  justify-content: center;
}

.y-datagrid__cell--align-right {
  justify-content: flex-end;
}

/* ─────────────────────── Checkbox ───────────────────────────── */

.y-datagrid__checkbox {
  width: 1rem;
  height: 1rem;
  cursor: pointer;
  accent-color: var(--color-brand-primary, currentColor);
}

/* ─────────────────────── Skeleton ───────────────────────────── */

.y-datagrid__skeleton-box {
  height: 0.75rem;
  width: 70%;
  border-radius: var(--radius-sm);
  background: var(--color-surface-muted);
  animation: y-datagrid-pulse 1.5s ease-in-out infinite;
}

.y-datagrid__skeleton-box--checkbox {
  width: 1rem;
  height: 1rem;
  border-radius: var(--radius-xs, 0.125rem);
}

@keyframes y-datagrid-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.4;
  }
}

/* ─────────────────────── Empty state ────────────────────────── */

.y-datagrid__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-8) var(--space-4);
  color: var(--color-text-secondary);
}

.y-datagrid__empty-text {
  margin: 0;
  font-size: var(--font-size-md);
}
</style>
