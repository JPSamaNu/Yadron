/**
 * Checkbox public types (design §6.7, req 31.1).
 *
 * Kept in a sibling `.ts` file rather than inside `Checkbox.vue` so the
 * package's Vue SFC shim in `env.d.ts` — which only re-exports the
 * component's default — does not hide these literal unions from
 * consumers. `Checkbox.vue` re-imports from here and the barrel in
 * `./index.ts` re-exports the types verbatim.
 */

/**
 * Props accepted by the Checkbox component.
 *
 * Supports both controlled (`v-model`) and uncontrolled (`defaultChecked`)
 * usage patterns.
 */
export interface CheckboxProps {
  /**
   * Controlled value. When provided, the component mirrors this prop and
   * emits `update:modelValue` on user interaction. Leave `undefined` to
   * run uncontrolled (see `defaultChecked`).
   */
  modelValue?: boolean;
  /**
   * Initial value for uncontrolled usage. Ignored once `modelValue` is
   * defined. Defaults to `false` when both are omitted.
   */
  defaultChecked?: boolean;
  /** Optional label text rendered next to the visual box. */
  label?: string;
  /** Renders the checkbox non-interactive and visually muted. */
  disabled?: boolean;
  /**
   * Tri-state visual — shows a "minus" glyph and sets the DOM
   * `indeterminate` property. Useful for "select all" toggles that
   * reflect a partial selection downstream.
   */
  indeterminate?: boolean;
  /**
   * Error indicator. Truthy values set `aria-invalid="true"` on the
   * input. If a non-empty string, renders the message below the
   * checkbox with `role="alert"`.
   */
  error?: string | boolean;
  /** Forwarded to the native input — useful when participating in forms. */
  name?: string;
  /** Forwarded to the native input — submitted when checked. */
  value?: string;
  /** Explicit id. When omitted, the implicit `<label>` wrap handles association. */
  id?: string;
}

/** Events emitted by the Checkbox component. */
export interface CheckboxEmits {
  (e: 'update:modelValue', next: boolean): void;
}
