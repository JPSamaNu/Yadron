/**
 * Breadcrumb public types (design §6.7).
 *
 * Kept in a sibling `.ts` file so consumers can import the types
 * without pulling in the Vue SFC runtime. The barrel `./index.ts`
 * re-exports these verbatim.
 */

/** A single breadcrumb item in the navigation trail. */
export interface BreadcrumbItem {
  /** Human-readable label displayed for this breadcrumb segment. */
  label: string;
  /** Navigation target. Omit for the current (last) item. */
  href?: string;
  /** Marks this item as the current page. Renders as plain text with `aria-current="page"`. */
  current?: boolean;
}

/** Props accepted by the `Breadcrumb` component. */
export interface BreadcrumbProps {
  /** Ordered list of breadcrumb items from root to current page. */
  items: BreadcrumbItem[];
  /**
   * Lucide icon name (PascalCase) used as separator between items.
   * Defaults to `'ChevronRight'`.
   */
  separator?: string;
}
