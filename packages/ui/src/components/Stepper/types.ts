/**
 * Stepper public types (design §6.7, requirements 31.1, 21.4, 32.1).
 *
 * Kept in a sibling `.ts` file so the package's Vue SFC shim does not
 * hide these literal unions from consumers. `Stepper.vue` re-imports
 * from here and the barrel in `./index.ts` re-exports the types.
 */

/** Status of an individual step in the progression. */
export type StepStatus = 'pending' | 'active' | 'done' | 'error';

/** A single step item definition. */
export interface StepItem {
  /** Short label displayed below or beside the step indicator. */
  label: string;
  /** Optional longer description shown beneath the label. */
  description?: string;
  /**
   * Step status. When omitted, the component derives it from the
   * `currentStep` prop: steps before current are `done`, the current
   * step is `active`, and steps after are `pending`.
   */
  status?: StepStatus;
}

/** Layout orientation of the stepper. */
export type StepperOrientation = 'horizontal' | 'vertical';

/** Public props contract for the Stepper component. */
export interface StepperProps {
  /** Array of step definitions. Minimum 2 steps. */
  items: StepItem[];
  /**
   * Zero-based index of the current active step. Steps before this
   * index are marked `done`; the step at this index is `active`;
   * steps after are `pending`. Individual `StepItem.status` overrides
   * take precedence when provided.
   */
  currentStep?: number;
  /**
   * Layout orientation. Defaults to `horizontal`.
   * Horizontal is used in onboarding (design §6.10).
   */
  orientation?: StepperOrientation;
}
