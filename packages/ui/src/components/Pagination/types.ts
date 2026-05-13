/**
 * Pagination public types (design §6, task 11.24).
 *
 * Kept in a sibling `.ts` file so the barrel in `./index.ts` can
 * re-export them without reaching into the SFC.
 */

/**
 * Props accepted by the `Pagination` component.
 *
 * `currentPage` supports `v-model` via `modelValue` + `update:modelValue`.
 */
export interface PaginationProps {
  /** Total number of pages. Must be ≥ 1. */
  totalPages: number;
  /** Currently active page (1-indexed). Supports v-model. */
  modelValue: number;
  /**
   * Number of page buttons shown on each side of the current page.
   * Defaults to 1. Controls how many siblings are visible before
   * ellipsis kicks in.
   */
  siblingCount?: number;
}
