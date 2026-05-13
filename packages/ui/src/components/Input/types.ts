/**
 * Input public types (design §6.7, task 11.8).
 *
 * Kept in a sibling `.ts` file rather than inside `Input.vue` so the
 * package's Vue SFC shim in `env.d.ts` — which only re-exports the
 * component's default — does not hide these literal unions from
 * consumers. `Input.vue` re-imports from here and the barrel in
 * `./index.ts` re-exports the types verbatim.
 */

/** Physical size; drives padding, font-size, and icon slot size. Matches Button scale. */
export type InputSize = 'sm' | 'md' | 'lg';

/** Supported native input types. */
export type InputType = 'text' | 'email' | 'password' | 'number' | 'tel' | 'url';

/**
 * Public props contract for the Input component.
 *
 * Consumers can use this interface to type wrapper components or
 * programmatic prop-spreading without importing the SFC directly.
 */
export interface InputProps {
  /** Native `type` attribute. Defaults to `'text'`. */
  type?: InputType;
  /** Placeholder text. Rendered natively by the browser. */
  placeholder?: string;
  /**
   * Error indicator. Truthy values set `aria-invalid="true"` on the
   * input and, if a non-empty string, render the message below with
   * `role="alert"`. Empty string and `false` are treated as "valid".
   */
  error?: string | boolean;
  /** Plain-text prefix (e.g. currency code, unit). */
  prefix?: string;
  /** Lucide icon name rendered as the prefix adornment. */
  prefixIcon?: string;
  /** Plain-text suffix (e.g. `kg`, `%`). */
  suffix?: string;
  /** Lucide icon name rendered as the suffix adornment. */
  suffixIcon?: string;
  /** Semantic size; defaults to `'md'`. */
  size?: InputSize;
  /** Native `disabled` attribute. */
  disabled?: boolean;
  /** Stable id for label association; auto-generated when omitted. */
  id?: string;
  /** Native `name` attribute (form submission). */
  name?: string;
  /** Native `autocomplete` attribute. */
  autocomplete?: string;
}
