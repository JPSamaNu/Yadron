/**
 * Badge barrel — re-exports the `Badge` component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Badge, type BadgeVariant } from '@yadron/ui';
 *
 * Covers requirement 31.1 (MVP component vocabulary) and 32.3
 * (quote winner chips).
 */

export { default as Badge } from './Badge.vue';
export type { BadgeVariant, BadgeSize, BadgeRounded, BadgeProps } from './types.js';
