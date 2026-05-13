/**
 * DatePicker public types (design §6.7, task 11.34).
 *
 * Kept in a sibling `.ts` file so consumers can import the types
 * without pulling in the Vue SFC runtime. The barrel `./index.ts`
 * re-exports these verbatim.
 */

/** Physical size; drives padding and font-size. Matches Input scale. */
export type DatePickerSize = 'sm' | 'md' | 'lg';

/**
 * Public props contract for the DatePicker component.
 *
 * Consumers can use this interface to type wrapper components or
 * programmatic prop-spreading without importing the SFC directly.
 */
export interface DatePickerProps {
  /**
   * The selected date value (v-model).
   * Accepts a `Date` object or an ISO 8601 date string (`YYYY-MM-DD`).
   * Emits the same type that was provided.
   */
  modelValue?: Date | string | null;

  /**
   * Placeholder text shown when no date is selected.
   * @default 'Seleccionar fecha'
   */
  placeholder?: string;

  /**
   * Minimum selectable date. Dates before this are disabled.
   */
  minDate?: Date | string;

  /**
   * Maximum selectable date. Dates after this are disabled.
   */
  maxDate?: Date | string;

  /**
   * Error indicator. Truthy values set `aria-invalid="true"` on the
   * trigger input and, if a non-empty string, render the message below
   * with `role="alert"`.
   */
  error?: string | boolean;

  /**
   * Semantic size; defaults to `'md'`.
   */
  size?: DatePickerSize;

  /**
   * Native `disabled` attribute. Prevents opening the calendar.
   */
  disabled?: boolean;

  /**
   * Stable id for label association; auto-generated when omitted.
   */
  id?: string;

  /**
   * Native `name` attribute (form submission).
   */
  name?: string;

  /**
   * Locale for date formatting.
   * @default 'es-MX'
   */
  locale?: string;
}
