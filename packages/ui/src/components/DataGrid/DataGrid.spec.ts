/**
 * DataGrid.spec.ts — exercises the public contract of `DataGrid.vue`.
 *
 * Covers requirement 31.1 (component vocabulary), 22.4 (virtualized grid),
 * and accessibility semantics (role="grid", aria-sort, aria-selected).
 *
 * Note: @tanstack/vue-virtual relies on element dimensions (ResizeObserver,
 * getBoundingClientRect) to compute which rows are visible. In jsdom these
 * APIs return zero dimensions. We mock the `useVirtualizer` composable to
 * return all rows as virtual items so we can test component logic without
 * a real browser layout engine.
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';

// Mock @tanstack/vue-virtual before importing the component
vi.mock('@tanstack/vue-virtual', () => ({
  useVirtualizer: (opts: any) => {
    // Return a ref that mimics the virtualizer API
    return computed(() => ({
      getVirtualItems: () => {
        const count = typeof opts.count === 'object' && 'value' in opts.count
          ? opts.count.value
          : typeof opts.count === 'function' ? opts.count() : opts.count;
        const estimateSize = opts.estimateSize;
        return Array.from({ length: count }, (_, i) => ({
          index: i,
          key: i,
          start: i * estimateSize(),
          end: (i + 1) * estimateSize(),
          size: estimateSize(),
        }));
      },
      getTotalSize: () => {
        const count = typeof opts.count === 'object' && 'value' in opts.count
          ? opts.count.value
          : typeof opts.count === 'function' ? opts.count() : opts.count;
        const estimateSize = opts.estimateSize;
        return count * estimateSize();
      },
      scrollToIndex: () => {},
      measure: () => {},
    }));
  },
}));

import DataGrid from './DataGrid.vue';
import type { DataGridColumn } from './types.js';

/** Sample columns for testing. */
const COLUMNS: DataGridColumn[] = [
  { key: 'id', header: 'ID', width: 80, sortable: true },
  { key: 'name', header: 'Name', width: 200, sortable: true },
  { key: 'value', header: 'Value', width: 120, align: 'right' },
];

/** Sample rows for testing. */
const ROWS = [
  { id: '1', name: 'Alpha', value: '100' },
  { id: '2', name: 'Beta', value: '200' },
  { id: '3', name: 'Gamma', value: '300' },
  { id: '4', name: 'Delta', value: '400' },
  { id: '5', name: 'Epsilon', value: '500' },
];

/** Helper to mount DataGrid with defaults. */
function mountGrid(overrides: Record<string, unknown> = {}) {
  return mount(DataGrid, {
    props: {
      columns: COLUMNS,
      rows: ROWS,
      rowKey: 'id',
      ...overrides,
    },
    attachTo: document.body,
  });
}

describe('DataGrid.vue', () => {
  describe('rendering', () => {
    it('renders the grid container with data-testid', () => {
      const wrapper = mountGrid();
      expect(wrapper.find('[data-testid="y-datagrid"]').exists()).toBe(true);
    });

    it('renders column headers from column definitions', () => {
      const wrapper = mountGrid();
      const headers = wrapper.findAll('[role="columnheader"]');
      // 3 columns (no selection column)
      expect(headers).toHaveLength(3);
      expect(headers[0]?.text()).toContain('ID');
      expect(headers[1]?.text()).toContain('Name');
      expect(headers[2]?.text()).toContain('Value');
    });

    it('renders rows with cell content', () => {
      const wrapper = mountGrid();
      const firstRow = wrapper.find('[data-testid="y-datagrid-row-0"]');
      expect(firstRow.exists()).toBe(true);
      expect(firstRow.text()).toContain('Alpha');
      expect(firstRow.text()).toContain('100');
    });

    it('applies role="grid" to the scroll container', () => {
      const wrapper = mountGrid();
      const grid = wrapper.find('[role="grid"]');
      expect(grid.exists()).toBe(true);
      expect(grid.attributes('aria-label')).toBe('Data grid');
    });

    it('sets aria-rowcount and aria-colcount', () => {
      const wrapper = mountGrid();
      const grid = wrapper.find('[role="grid"]');
      expect(grid.attributes('aria-rowcount')).toBe('6'); // 5 rows + 1 header
      expect(grid.attributes('aria-colcount')).toBe('3');
    });

    it('uses custom ariaLabel prop', () => {
      const wrapper = mountGrid({ ariaLabel: 'Shipments table' });
      const grid = wrapper.find('[role="grid"]');
      expect(grid.attributes('aria-label')).toBe('Shipments table');
    });
  });

  describe('column definitions', () => {
    it('applies column width styles', () => {
      const wrapper = mountGrid();
      const header = wrapper.find('[data-testid="y-datagrid-header-id"]');
      expect(header.attributes('style')).toContain('width: 80px');
    });

    it('applies alignment class to header cells', () => {
      const wrapper = mountGrid();
      const valueHeader = wrapper.find('[data-testid="y-datagrid-header-value"]');
      expect(valueHeader.classes()).toContain('y-datagrid__header-cell--align-right');
    });

    it('marks sortable columns with sortable class', () => {
      const wrapper = mountGrid();
      const idHeader = wrapper.find('[data-testid="y-datagrid-header-id"]');
      const valueHeader = wrapper.find('[data-testid="y-datagrid-header-value"]');
      expect(idHeader.classes()).toContain('y-datagrid__header-cell--sortable');
      expect(valueHeader.classes()).not.toContain('y-datagrid__header-cell--sortable');
    });

    it('uses renderCell function when provided', () => {
      const columns: DataGridColumn[] = [
        { key: 'name', header: 'Name', width: 200, renderCell: (val) => `[${val}]` },
      ];
      const wrapper = mountGrid({ columns });
      const firstRow = wrapper.find('[data-testid="y-datagrid-row-0"]');
      expect(firstRow.exists()).toBe(true);
      expect(firstRow.text()).toContain('[Alpha]');
    });
  });

  describe('sort behavior', () => {
    it('emits sort event when a sortable column header is clicked', async () => {
      const wrapper = mountGrid();
      const idHeader = wrapper.find('[data-testid="y-datagrid-header-id"]');

      await idHeader.trigger('click');

      const emitted = wrapper.emitted('sort');
      expect(emitted).toHaveLength(1);
      expect(emitted![0]![0]).toEqual({ key: 'id', direction: 'asc' });
    });

    it('cycles sort direction: asc → desc → null', async () => {
      const wrapper = mountGrid();
      const idHeader = wrapper.find('[data-testid="y-datagrid-header-id"]');

      await idHeader.trigger('click'); // asc
      await idHeader.trigger('click'); // desc
      await idHeader.trigger('click'); // null

      const emitted = wrapper.emitted('sort')!;
      expect(emitted[0]![0]).toEqual({ key: 'id', direction: 'asc' });
      expect(emitted[1]![0]).toEqual({ key: 'id', direction: 'desc' });
      expect(emitted[2]![0]).toEqual({ key: '', direction: null });
    });

    it('does NOT emit sort when a non-sortable column is clicked', async () => {
      const wrapper = mountGrid();
      const valueHeader = wrapper.find('[data-testid="y-datagrid-header-value"]');

      await valueHeader.trigger('click');

      expect(wrapper.emitted('sort')).toBeUndefined();
    });

    it('sets aria-sort attribute on sortable columns', async () => {
      const wrapper = mountGrid();
      const idHeader = wrapper.find('[data-testid="y-datagrid-header-id"]');

      // Initially "none"
      expect(idHeader.attributes('aria-sort')).toBe('none');

      await idHeader.trigger('click');
      expect(idHeader.attributes('aria-sort')).toBe('ascending');

      await idHeader.trigger('click');
      expect(idHeader.attributes('aria-sort')).toBe('descending');
    });

    it('does NOT set aria-sort on non-sortable columns', () => {
      const wrapper = mountGrid();
      const valueHeader = wrapper.find('[data-testid="y-datagrid-header-value"]');
      expect(valueHeader.attributes('aria-sort')).toBeUndefined();
    });
  });

  describe('selection', () => {
    it('shows checkboxes when selectionMode is multi', () => {
      const wrapper = mountGrid({ selectionMode: 'multi' });
      const selectAll = wrapper.find('[data-testid="y-datagrid-select-all"]');
      expect(selectAll.exists()).toBe(true);

      const rowCheckbox = wrapper.find('[data-testid="y-datagrid-select-0"]');
      expect(rowCheckbox.exists()).toBe(true);
    });

    it('does NOT show checkboxes when selectionMode is none', () => {
      const wrapper = mountGrid({ selectionMode: 'none' });
      expect(wrapper.find('[data-testid="y-datagrid-select-all"]').exists()).toBe(false);
      expect(wrapper.find('[data-testid="y-datagrid-select-0"]').exists()).toBe(false);
    });

    it('emits update:selectedKeys when a row checkbox is toggled', async () => {
      const wrapper = mountGrid({
        selectionMode: 'multi',
        selectedKeys: new Set<string>(),
      });

      const checkbox = wrapper.find('[data-testid="y-datagrid-select-0"]');
      await checkbox.setValue(true);

      const emitted = wrapper.emitted('update:selectedKeys');
      expect(emitted).toHaveLength(1);
      expect(emitted![0]![0]).toEqual(new Set(['1']));
    });

    it('select-all checkbox selects all rows', async () => {
      const wrapper = mountGrid({
        selectionMode: 'multi',
        selectedKeys: new Set<string>(),
      });

      const selectAll = wrapper.find('[data-testid="y-datagrid-select-all"]');
      await selectAll.setValue(true);

      const emitted = wrapper.emitted('update:selectedKeys');
      expect(emitted).toHaveLength(1);
      expect(emitted![0]![0]).toEqual(new Set(['1', '2', '3', '4', '5']));
    });

    it('select-all checkbox deselects all when all are selected', async () => {
      const wrapper = mountGrid({
        selectionMode: 'multi',
        selectedKeys: new Set(['1', '2', '3', '4', '5']),
      });

      const selectAll = wrapper.find('[data-testid="y-datagrid-select-all"]');
      await selectAll.setValue(false);

      const emitted = wrapper.emitted('update:selectedKeys');
      expect(emitted).toHaveLength(1);
      expect(emitted![0]![0]).toEqual(new Set());
    });

    it('single selection mode clears previous selection', async () => {
      const wrapper = mountGrid({
        selectionMode: 'single',
        selectedKeys: new Set(['1']),
      });

      const checkbox = wrapper.find('[data-testid="y-datagrid-select-1"]');
      await checkbox.setValue(true);

      const emitted = wrapper.emitted('update:selectedKeys');
      expect(emitted).toHaveLength(1);
      expect(emitted![0]![0]).toEqual(new Set(['2']));
    });

    it('sets aria-selected on selected rows', () => {
      const wrapper = mountGrid({
        selectionMode: 'multi',
        selectedKeys: new Set(['1']),
      });

      const row0 = wrapper.find('[data-testid="y-datagrid-row-0"]');
      const row1 = wrapper.find('[data-testid="y-datagrid-row-1"]');
      expect(row0.attributes('aria-selected')).toBe('true');
      expect(row1.attributes('aria-selected')).toBe('false');
    });

    it('includes selection column in aria-colcount', () => {
      const wrapper = mountGrid({ selectionMode: 'multi' });
      const grid = wrapper.find('[role="grid"]');
      expect(grid.attributes('aria-colcount')).toBe('4'); // 3 cols + 1 selection
    });
  });

  describe('loading state', () => {
    it('renders skeleton rows when loading is true', () => {
      const wrapper = mountGrid({ loading: true, skeletonRows: 5 });
      const skeletonRows = wrapper.findAll('.y-datagrid__row--skeleton');
      expect(skeletonRows).toHaveLength(5);
    });

    it('sets data-loading attribute when loading', () => {
      const wrapper = mountGrid({ loading: true });
      const grid = wrapper.find('[data-testid="y-datagrid"]');
      expect(grid.attributes('data-loading')).toBe('true');
    });

    it('does NOT render data rows when loading', () => {
      const wrapper = mountGrid({ loading: true });
      expect(wrapper.find('[data-testid="y-datagrid-row-0"]').exists()).toBe(false);
    });
  });

  describe('empty state', () => {
    it('renders default empty message when rows is empty', () => {
      const wrapper = mountGrid({ rows: [] });
      const empty = wrapper.find('[data-testid="y-datagrid-empty"]');
      expect(empty.exists()).toBe(true);
      expect(empty.text()).toContain('No hay datos disponibles');
    });

    it('renders custom empty slot content', () => {
      const wrapper = mount(DataGrid, {
        props: { columns: COLUMNS, rows: [], rowKey: 'id' },
        slots: { empty: '<div class="custom-empty">Nothing here</div>' },
      });

      const empty = wrapper.find('[data-testid="y-datagrid-empty"]');
      expect(empty.exists()).toBe(true);
      expect(empty.find('.custom-empty').text()).toBe('Nothing here');
    });

    it('does NOT render empty state when rows exist', () => {
      const wrapper = mountGrid();
      expect(wrapper.find('[data-testid="y-datagrid-empty"]').exists()).toBe(false);
    });
  });

  describe('accessibility', () => {
    it('grid container is keyboard-focusable', () => {
      const wrapper = mountGrid();
      const grid = wrapper.find('[role="grid"]');
      expect(grid.attributes('tabindex')).toBe('0');
    });

    it('header row has aria-rowindex=1', () => {
      const wrapper = mountGrid();
      const headerRow = wrapper.find('[role="row"]');
      expect(headerRow.attributes('aria-rowindex')).toBe('1');
    });

    it('data rows have sequential aria-rowindex starting at 2', () => {
      const wrapper = mountGrid();
      const row0 = wrapper.find('[data-testid="y-datagrid-row-0"]');
      expect(row0.exists()).toBe(true);
      expect(row0.attributes('aria-rowindex')).toBe('2');
    });

    it('column headers have role="columnheader"', () => {
      const wrapper = mountGrid();
      const headers = wrapper.findAll('[role="columnheader"]');
      expect(headers.length).toBeGreaterThan(0);
    });

    it('cells have role="gridcell"', () => {
      const wrapper = mountGrid();
      const cells = wrapper.findAll('[role="gridcell"]');
      expect(cells.length).toBeGreaterThan(0);
    });
  });

  describe('row click', () => {
    it('emits rowClick when a row is clicked', async () => {
      const wrapper = mountGrid();
      const row = wrapper.find('[data-testid="y-datagrid-row-0"]');
      expect(row.exists()).toBe(true);
      await row.trigger('click');

      const emitted = wrapper.emitted('rowClick');
      expect(emitted).toHaveLength(1);
      expect(emitted![0]![0]).toEqual(ROWS[0]);
    });
  });
});
