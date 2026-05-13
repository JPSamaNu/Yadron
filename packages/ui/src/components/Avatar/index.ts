/**
 * Avatar barrel — re-exports the `Avatar` component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Avatar, type AvatarSize, type AvatarStatus } from '@yadron/ui';
 *
 * Covers requirement 31.1 (MVP component vocabulary) and design §6.7.
 */

export { default as Avatar } from './Avatar.vue';
export type { AvatarSize, AvatarStatus, AvatarProps } from './types.js';
