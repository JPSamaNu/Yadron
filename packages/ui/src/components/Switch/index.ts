/**
 * Switch barrel — re-exports the `Switch` component and its types (design §6.7, req 31.1).
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Switch } from '@yadron/ui';
 *   import type { SwitchProps } from '@yadron/ui';
 */

export { default as Switch } from './Switch.vue';
export type { SwitchProps, SwitchEmits } from './types.js';
