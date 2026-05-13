/**
 * EmptyState barrel — re-exports the `EmptyState` component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { EmptyState, type EmptyStateProps } from '@yadron/ui';
 *
 * Covers requirement 31.1 (MVP component vocabulary) and 39.2
 * (accessibility for empty-state screens).
 */

export { default as EmptyState } from './EmptyState.vue';
export type { EmptyStateProps } from './types.js';
