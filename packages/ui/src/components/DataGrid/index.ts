/**
 * DataGrid barrel — re-exports the `DataGrid` component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { DataGrid } from '@yadron/ui';
 *   import type { DataGridColumn, DataGridProps, SortDirection } from '@yadron/ui';
 */

export { default as DataGrid } from './DataGrid.vue';
export type {
  ColumnAlign,
  DataGridColumn,
  DataGridEmits,
  DataGridProps,
  SelectionMode,
  SortDirection,
  SortState,
} from './types.js';
