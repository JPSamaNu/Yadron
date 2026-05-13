/**
 * Button barrel — re-exports the `Button` component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Button, type ButtonVariant } from '@yadron/ui';
 *
 * Types are forwarded so consumers can narrow props in their own
 * wrappers without reaching into the SFC file directly.
 */

export { default as Button } from './Button.vue';
export type { ButtonVariant, ButtonSize, ButtonType, ButtonAs } from './types.js';
