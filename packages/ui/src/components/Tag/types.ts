/**
 * Tag type definitions (design §6.7, requirement 31.1).
 *
 * Tags are non-interactive labels for categorization. Unlike Badge
 * (pill-shaped status indicators), Tags use `radius-sm` for a softer
 * rectangular shape and support an optional remove action.
 */

/** Semantic color variants for the Tag component. */
export type TagVariant = 'default' | 'primary' | 'success' | 'warning' | 'error';

/** Available sizes for the Tag component. */
export type TagSize = 'sm' | 'md';

/** Props accepted by the Tag component. */
export interface TagProps {
  /**
   * Semantic color role. Defaults to `default` (neutral).
   * Maps to semantic color tokens from the alias layer.
   */
  variant?: TagVariant;
  /** Size. `sm` for dense contexts, `md` (default) for standalone use. */
  size?: TagSize;
  /**
   * When true, renders a close (×) button that emits the `remove` event.
   * The button includes an accessible `aria-label`.
   */
  removable?: boolean;
}
