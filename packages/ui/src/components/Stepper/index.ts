/**
 * Stepper barrel — re-exports the `Stepper` component and its public types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Stepper, type StepItem } from '@yadron/ui';
 *
 * Covers requirement 31.1 (MVP component vocabulary), 21.4 (onboarding
 * stepper), and 32.1 (key-screen layout).
 */

export { default as Stepper } from './Stepper.vue';
export type {
  StepItem,
  StepStatus,
  StepperOrientation,
  StepperProps,
} from './types.js';
