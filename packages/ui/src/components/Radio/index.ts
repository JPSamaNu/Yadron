/**
 * Radio barrel — re-exports Radio, RadioGroup, and their types (design §6.7, req 31.1).
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Radio, RadioGroup } from '@yadron/ui';
 *   import type { RadioProps, RadioGroupProps } from '@yadron/ui';
 */

export { default as Radio } from './Radio.vue';
export { default as RadioGroup } from './RadioGroup.vue';
export type {
  RadioProps,
  RadioEmits,
  RadioGroupProps,
  RadioGroupEmits,
} from './types.js';
