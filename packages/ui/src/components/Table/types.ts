/**
 * Table public types (design §6.7).
 *
 * Kept in a sibling `.ts` file so the package barrel can re-export
 * these literal unions without depending on the SFC shim.
 */

/** Row density — controls vertical padding on cells. */
export type TableDensity = 'compact' | 'comfortable';

/**
 * Props accepted by the `Table` component.
 *
 * The Table is a semantic HTML table wrapper with slot-based API.
 * It does NOT own column/row data — consumers compose `<thead>`,
 * `<tbody>`, and `<tfoot>` content via named slots.
 */
export interface TableProps {
  /** Row density. Defaults to `'comfortable'`. */
  density?: TableDensity;
  /** Whether odd rows get a subtle background stripe. */
  striped?: boolean;
  /** Whether rows highlight on pointer hover. */
  hoverable?: boolean;
  /** Accessible caption describing the table's purpose. */
  caption?: string;
}
