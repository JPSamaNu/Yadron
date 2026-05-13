/**
 * Switch public types (design §6.7, req 31.1).
 *
 * Kept in a sibling `.ts` file so the barrel in `./index.ts` can
 * re-export the types verbatim for consumers importing from `@yadron/ui`.
 */

/**
 * Props accepted by the Switch component.
 *
 * Switch is for binary settings with immediate effect (design §6.7).
 * Use Checkbox for multi-select or consent scenarios.
 */
export interface SwitchProps {
  /**
   * Controlled value (boolean). Bind with `v-model` for two-way sync.
   * Emits `update:modelValue` on user interaction.
   */
  modelValue?: boolean;
  /** Optional label text rendered to the right of the toggle. */
  label?: string;
  /** Renders the switch non-interactive and visually muted. */
  disabled?: boolean;
  /** Visual size variant. Defaults to `'md'`. */
  size?: 'sm' | 'md';
  /** Explicit id forwarded to the underlying button element. */
  id?: string;
}

/** Events emitted by the Switch component. */
export interface SwitchEmits {
  (e: 'update:modelValue', next: boolean): void;
}
