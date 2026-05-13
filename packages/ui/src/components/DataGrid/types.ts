/**
 * DataGrid public types (design §6.7, task 11.14).
 *
 * Defines the column configuration, sort state, selection mode,
 * and component props for the virtualized DataGrid.
 */

/** Sort direction for sortable columns. */
export type SortDirection = 'asc' | 'desc' | null;

/** Column text alignment. */
export type ColumnAlign = 'left' | 'center' | 'right';

/** Selection mode for row selection. */
export type SelectionMode = 'single' | 'multi' | 'none';

/** Column definition for the DataGrid. */
export interface DataGridColumn<T = Record<string, unknown>> {
  /** Unique key identifying this column (maps to row data property). */
  key: string;
  /** Display header text. */
  header: string;
  /** Column width in pixels. Defaults to 150. */
  width?: number;
  /** Minimum column width in pixels. Defaults to 80. */
  minWidth?: number;
  /** Whether this column is sortable. Defaults to false. */
  sortable?: boolean;
  /** Text alignment within cells. Defaults to 'left'. */
  align?: ColumnAlign;
  /** Custom cell render function. Receives the cell value and the full row. */
  renderCell?: (value: unknown, row: T) => string;
}

/** Sort state emitted by the DataGrid. */
export interface SortState {
  /** Column key being sorted. */
  key: string;
  /** Sort direction. */
  direction: SortDirection;
}

/** Props accepted by the DataGrid component. */
export interface DataGridProps<T = Record<string, unknown>> {
  /** Column definitions. */
  columns: DataGridColumn<T>[];
  /** Row data array. */
  rows: T[];
  /** Unique key property on each row object. */
  rowKey: keyof T & string;
  /** Row height in pixels for virtualization. Defaults to 40. */
  rowHeight?: number;
  /** Maximum visible height in pixels. Defaults to 600. */
  maxHeight?: number;
  /** Selection mode. Defaults to 'none'. */
  selectionMode?: SelectionMode;
  /** Currently selected row keys (controlled). */
  selectedKeys?: Set<string>;
  /** Whether to show loading skeleton rows. */
  loading?: boolean;
  /** Number of skeleton rows to show when loading. Defaults to 10. */
  skeletonRows?: number;
  /** Whether the first column should be sticky. */
  stickyFirstColumn?: boolean;
  /** Accessible label for the grid. */
  ariaLabel?: string;
}

/** Emits from the DataGrid component. */
export interface DataGridEmits<T = Record<string, unknown>> {
  /** Emitted when a sortable column header is clicked. */
  (e: 'sort', state: SortState): void;
  /** Emitted when row selection changes. */
  (e: 'update:selectedKeys', keys: Set<string>): void;
  /** Emitted when a row is clicked. */
  (e: 'rowClick', row: T): void;
}
