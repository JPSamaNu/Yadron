/**
 * Select public types (design §6.7).
 *
 * Kept in a sibling `.ts` file so consumers can import the types
 * without pulling in the Vue SFC runtime. The barrel `./index.ts`
 * re-exports these verbatim.
 */

/** A single option in the dropdown list. */
export interface SelectOption {
  /** The value submitted / emitted on selection. */
  value: string;
  /** Human-readable label displayed in the trigger and list. */
  label: string;
  /** When `true`, the option is visible but non-interactive. */
  disabled?: boolean;
}

/** Physical size; drives padding, font-size, and icon slot size. */
export type SelectSize = 'sm' | 'md' | 'lg';

/** Props accepted by the `Select` component. */
export interface SelectProps {
  /** The list of selectable options. */
  options: SelectOption[];
  /** Controlled value (v-model). */
  modelValue?: string;
  /** Placeholder text shown when no value is selected. */
  placeholder?: string;
  /** Semantic size; defaults to `'md'`. */
  size?: SelectSize;
  /** Renders the select non-interactive and visually muted. */
  disabled?: boolean;
  /**
   * Error indicator. Truthy values set `aria-invalid="true"` on the
   * trigger. A non-empty string renders as a message below.
   */
  error?: string | boolean;
  /** Explicit id for the trigger element. */
  id?: string;
  /** Native `name` attribute (form submission). */
  name?: string;
  /** Controlled open state of the dropdown. */
  open?: boolean;
  /** Initial open state when uncontrolled. Defaults to `false`. */
  defaultOpen?: boolean;
  /**
   * Whether to render the dropdown in a portal (teleported to body).
   * Defaults to `true`. Set to `false` in test environments.
   */
  usePortal?: boolean;
}
