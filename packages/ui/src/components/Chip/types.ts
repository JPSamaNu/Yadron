/**
 * Chip type definitions (design §6.7, task 11.16).
 *
 * A Chip is an interactive filter/selection token used on the quoting
 * screen for active filters and in the backoffice for multi-select
 * filter strips. Unlike Badge (purely presentational), Chip supports
 * dismiss and select interactions.
 */

/** Visual treatment of the chip surface. */
export type ChipVariant = 'filled' | 'outlined';

export interface ChipProps {
  /** Visual variant. Defaults to `filled`. */
  variant?: ChipVariant;
  /**
   * When true, renders a dismiss (×) button and emits `dismiss`
   * when clicked.
   */
  dismissible?: boolean;
  /**
   * When true, the chip acts as a toggle. Clicking it flips the
   * `selected` state and emits `select` with the new value.
   */
  selectable?: boolean;
  /** Current selected state (controlled). Only meaningful when `selectable` is true. */
  selected?: boolean;
  /** Disables all interactions. */
  disabled?: boolean;
  /**
   * Optional leading icon name from the Lucide set. Rendered via
   * the `Icon` wrapper component.
   */
  icon?: string;
}
