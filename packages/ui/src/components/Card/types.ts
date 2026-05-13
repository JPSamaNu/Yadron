/**
 * Card public types (design §6.7, requirement 31.1).
 *
 * Kept in a sibling `.ts` file so the barrel in `./index.ts`
 * re-exports the types verbatim and consumers can import them
 * directly from `@yadron/ui`.
 */

/** Padding scale applied to the card body. Maps to `--space-*` tokens. */
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

/** Shadow elevation. `none` is flat; `sm` and `md` add subtle depth. */
export type CardShadow = 'none' | 'sm' | 'md';

/** Public props contract for the Card component. */
export interface CardProps {
  /**
   * Internal padding applied to the card body (default slot area).
   * Header and footer slots have their own padding that matches
   * this value for visual consistency.
   * @default 'md'
   */
  padding?: CardPadding;
  /**
   * Whether the card renders a visible border.
   * @default true
   */
  border?: boolean;
  /**
   * Shadow elevation level.
   * @default 'none'
   */
  shadow?: CardShadow;
}
