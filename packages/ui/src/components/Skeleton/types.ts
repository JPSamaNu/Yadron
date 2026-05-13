/**
 * Skeleton public types (design §6.7, requirement 31.1).
 *
 * Kept in a sibling `.ts` file so the barrel in `./index.ts` can
 * re-export the types without relying on the Vue SFC shim.
 */

/** Shape of the skeleton placeholder. */
export type SkeletonShape = 'text' | 'circle' | 'rounded';

/** Public props contract for the Skeleton component. */
export interface SkeletonProps {
  /**
   * Shape of the placeholder.
   * - `text` — rectangle (default), used for text lines.
   * - `circle` — perfect circle, used for avatars.
   * - `rounded` — rounded rectangle, used for cards/images.
   */
  shape?: SkeletonShape;
  /**
   * CSS width value. Defaults to `'100%'` for text/rounded, and
   * `'2.5rem'` for circle.
   */
  width?: string;
  /**
   * CSS height value. Defaults to `'1rem'` for text, `'2.5rem'` for
   * circle, and `'4rem'` for rounded.
   */
  height?: string;
}
