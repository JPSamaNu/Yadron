/**
 * Alert barrel — re-exports the `Alert` component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Alert, type AlertVariant } from '@yadron/ui';
 *
 * Covers requirement 31.1 (MVP component vocabulary) and 39.2
 * (accessibility roles for feedback components).
 */

export { default as Alert } from './Alert.vue';
export type { AlertVariant, AlertProps } from './types.js';
