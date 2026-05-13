/**
 * FormField public types (design §6.7, task 11.33).
 *
 * Kept in a sibling `.ts` file so consumers can import the types
 * without pulling in the Vue SFC runtime. The barrel `./index.ts`
 * re-exports these verbatim.
 */

/**
 * Props accepted by the FormField component.
 *
 * FormField is a wrapper that pairs a `<label>` with any form input
 * (Input, Select, Checkbox, etc.) plus optional helper text and error
 * message. It generates a unique id and passes it to the default slot
 * via scoped slot so the child input can associate with the label.
 */
export interface FormFieldProps {
  /** Label text rendered inside a `<label>` element. */
  label: string;
  /**
   * When `true`, renders a required indicator (asterisk) next to the
   * label. Does NOT add the native `required` attribute — that is the
   * child input's responsibility.
   */
  required?: boolean;
  /**
   * Helper text displayed below the input in a muted style. Provides
   * additional context or instructions. Hidden when `error` is set.
   */
  helperText?: string;
  /**
   * Error message. When set (non-empty string), replaces the helper
   * text, renders in error color, and carries `role="alert"` for
   * screen reader announcement.
   */
  error?: string;
  /**
   * Explicit id for the input. When omitted, FormField generates a
   * unique id via `useId()` and passes it to the scoped slot.
   */
  id?: string;
}

/**
 * Scoped slot payload exposed by FormField's default slot.
 *
 * Child inputs should bind the `id` so the `<label for="...">` and
 * `aria-describedby` associations work correctly.
 */
export interface FormFieldSlotProps {
  /** The id the child input should use (for label association). */
  id: string;
  /** The id of the description element (helper or error) for `aria-describedby`. */
  describedBy?: string;
  /** Whether the field is currently in an error state. */
  hasError: boolean;
}
