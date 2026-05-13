/**
 * Badge public types (design §6.7, requirements 31.1, 32.3).
 *
 * Kept in a sibling `.ts` file rather than inside `Badge.vue` so the
 * package's Vue SFC shim in `env.d.ts` — which only re-exports the
 * component's default — does not hide these literal unions from
 * consumers. `Badge.vue` re-imports from here and the barrel in
 * `./index.ts` re-exports the types verbatim.
 */

/** Semantic color role. Maps to alias tokens for automatic dark-mode support. */
export type BadgeVariant =
  | 'neutral'
  | 'primary'
  | 'success'
  | 'warning'
  | 'error'
  | 'info';

/** Physical size; drives padding and font-size. */
export type BadgeSize = 'sm' | 'md';

/** Shape. `full` gives a pill; `md` softens to a rectangle for dense contexts. */
export type BadgeRounded = 'md' | 'full';

/** Public props contract for the Badge component. */
export interface BadgeProps {
  /**
   * Semantic color role. Defaults to `neutral`. Feedback variants
   * resolve through the `--color-feedback-*` alias tokens so they
   * flip automatically in dark mode.
   */
  variant?: BadgeVariant;
  /** `sm` for inline/table density, `md` (default) for standalone chips. */
  size?: BadgeSize;
  /**
   * When true renders a small colored dot before the slot content.
   * Purely decorative — always `aria-hidden` — the accessible label
   * is the badge's text content.
   */
  dot?: boolean;
  /**
   * Shape. `full` (default) gives a pill; `md` softens to a rectangle
   * for use inside dense tables or next to square inputs.
   */
  rounded?: BadgeRounded;
  /**
   * Optional Lucide icon name (PascalCase) rendered at the left
   * position via the `Icon` wrapper. Sized to match the badge's
   * density (`sm` badge → `sm` icon).
   */
  icon?: string;
}
