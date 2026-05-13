/**
 * Input barrel — re-exports the `Input` component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Input, type InputSize, type InputProps } from '@yadron/ui';
 *
 * Types are forwarded so consumers can narrow props in their own
 * wrappers without reaching into the SFC file directly.
 *
 * See design §6.7 and task 11.8.
 */

export { default as Input } from './Input.vue';
export type { InputSize, InputType, InputProps } from './types.js';
