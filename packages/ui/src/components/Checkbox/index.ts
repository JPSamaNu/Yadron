/**
 * Checkbox barrel — re-exports the `Checkbox` component and its types (design §6.7, req 31.1).
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Checkbox } from '@yadron/ui';
 *   import type { CheckboxProps } from '@yadron/ui';
 */

export { default as Checkbox } from './Checkbox.vue';
export type { CheckboxProps, CheckboxEmits } from './types.js';
