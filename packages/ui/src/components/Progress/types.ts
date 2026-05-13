/**
 * Progress public types (design §6.7, requirement 31.1).
 *
 * Kept in a sibling `.ts` file so the package's Vue SFC shim does
 * not hide these literal unions from consumers. `Progress.vue`
 * re-imports from here and the barrel in `./index.ts` re-exports
 * the types verbatim.
 */

/** Semantic color variant for the progress bar fill. */
export type ProgressVariant = 'default' | 'success' | 'warning' | 'error';

/** Physical height of the progress track. */
export type ProgressSize = 'sm' | 'md' | 'lg';

/** Public props contract for the Progress component. */
export interface ProgressProps {
  /**
   * Current progress value (0–max). When `undefined` or `null`,
   * the component enters indeterminate mode with an animated stripe.
   */
  value?: number | null;
  /**
   * Maximum value. Defaults to `100`. The fill percentage is
   * computed as `clamp(0, value, max) / max * 100`.
   */
  max?: number;
  /** Semantic color variant. Defaults to `'default'` (primary brand). */
  variant?: ProgressVariant;
  /** Height of the track. Defaults to `'md'`. */
  size?: ProgressSize;
  /**
   * When true, renders a percentage label (e.g. "45%") next to the bar.
   * In indeterminate mode the label is omitted regardless of this prop.
   */
  label?: boolean;
}
