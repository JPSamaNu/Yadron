/**
 * Progress barrel — re-exports the `Progress` component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Progress, type ProgressVariant } from '@yadron/ui';
 *
 * Covers requirement 31.1 (MVP component vocabulary) and design §6.7.
 */

export { default as Progress } from './Progress.vue';
export type { ProgressVariant, ProgressSize, ProgressProps } from './types.js';
