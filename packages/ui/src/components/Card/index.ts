/**
 * Card barrel — re-exports the `Card` component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Card, type CardPadding, type CardShadow } from '@yadron/ui';
 *
 * Covers requirement 31.1 (MVP component vocabulary) and design §6.7.
 */

export { default as Card } from './Card.vue';
export type { CardPadding, CardShadow, CardProps } from './types.js';
