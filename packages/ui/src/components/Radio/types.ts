/**
 * Radio & RadioGroup public types (design §6.7, req 31.1).
 *
 * Kept in a sibling `.ts` file so the package barrel can re-export
 * literal unions without relying on the Vue SFC shim.
 */

/**
 * Props accepted by the Radio component.
 *
 * A Radio represents a single option within a group. It participates
 * in v-model binding via string values and relies on a shared `name`
 * attribute (provided directly or inherited from RadioGroup) for
 * native radio-group semantics.
 */
export interface RadioProps {
  /**
   * The current selected value of the radio group. When this matches
   * the radio's own `value`, the radio renders as checked.
   */
  modelValue?: string;
  /** The value this radio represents within its group. */
  value: string;
  /** Shared name attribute for native radio grouping. */
  name?: string;
  /** Optional label text rendered next to the visual indicator. */
  label?: string;
  /** Renders the radio non-interactive and visually muted. */
  disabled?: boolean;
  /**
   * Error indicator. Truthy values set `aria-invalid="true"` on the
   * input. If a non-empty string, renders the message below the
   * radio with `role="alert"`.
   */
  error?: string | boolean;
  /** Explicit id. When omitted, an auto-generated id is used. */
  id?: string;
}

/** Events emitted by the Radio component. */
export interface RadioEmits {
  (e: 'update:modelValue', next: string): void;
}

/**
 * Props accepted by the RadioGroup component.
 *
 * RadioGroup manages the shared `name` and `v-model` for a set of
 * child Radio components via provide/inject.
 */
export interface RadioGroupProps {
  /** The currently selected value within the group. */
  modelValue?: string;
  /** Shared name attribute applied to all child radios. */
  name: string;
  /** Disables all child radios when true. */
  disabled?: boolean;
  /**
   * Error indicator applied to the group. Individual radios inherit
   * this unless they specify their own error prop.
   */
  error?: string | boolean;
  /** Optional legend text for the fieldset. */
  legend?: string;
}

/** Events emitted by the RadioGroup component. */
export interface RadioGroupEmits {
  (e: 'update:modelValue', next: string): void;
}

/**
 * Injection context provided by RadioGroup to child Radio components.
 * @internal
 */
export interface RadioGroupContext {
  name: string;
  modelValue: string | undefined;
  disabled: boolean;
  error: string | boolean | undefined;
  select: (value: string) => void;
}
