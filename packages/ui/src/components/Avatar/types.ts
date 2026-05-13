/**
 * Avatar public types (design §6.7, requirement 31.1).
 *
 * Kept in a sibling `.ts` file so the package's Vue SFC shim does not
 * hide these literal unions from consumers. `Avatar.vue` re-imports
 * from here and the barrel in `./index.ts` re-exports the types.
 */

/** Physical size — maps to fixed pixel dimensions. */
export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

/** Online presence status indicator. */
export type AvatarStatus = 'online' | 'offline' | 'busy';

/** Public props contract for the Avatar component. */
export interface AvatarProps {
  /**
   * Image source URL. When provided and loadable, the avatar renders
   * the image. On load failure, falls back to initials derived from `name`.
   */
  src?: string;
  /**
   * User display name. Used to derive initials (first letter of first
   * and last word) when no image is available or image fails to load.
   */
  name?: string;
  /**
   * Accessible alt text for the image. Falls back to `name` if not
   * provided. Always set on the `<img>` element.
   */
  alt?: string;
  /**
   * Physical size of the avatar circle.
   * - `sm` = 24px
   * - `md` = 32px (default)
   * - `lg` = 40px
   * - `xl` = 48px
   */
  size?: AvatarSize;
  /**
   * Optional status indicator dot rendered at the bottom-right corner.
   * When undefined, no status dot is shown.
   */
  status?: AvatarStatus;
}
