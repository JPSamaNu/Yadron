/**
 * Alert public types (design §6.7, requirements 31.1, 39.2).
 *
 * Kept in a sibling `.ts` file rather than inside `Alert.vue` so the
 * package's Vue SFC shim in `env.d.ts` — which only re-exports the
 * component's default — does not hide these literal unions from
 * consumers. `Alert.vue` re-imports from here and the barrel in
 * `./index.ts` re-exports the types verbatim.
 */

/** Semantic variant controlling color, icon, and ARIA role. */
export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

/** Public props contract for the Alert component. */
export interface AlertProps {
  /**
   * Semantic variant. Determines background/foreground colors via
   * `--color-feedback-*` alias tokens, the default icon, and the
   * ARIA role (`alert` for error/warning, `status` for info/success).
   */
  variant?: AlertVariant;
  /**
   * Optional bold title rendered above the body slot content.
   * When omitted the alert renders only the slot body.
   */
  title?: string;
  /**
   * When true renders a close button that emits `dismiss` on click.
   * The close button is keyboard-accessible and labeled for screen readers.
   */
  dismissible?: boolean;
  /**
   * Optional Lucide icon name (PascalCase) to override the default
   * variant icon. When not provided, a sensible default is chosen
   * per variant (Info, CheckCircle, AlertTriangle, XCircle).
   */
  icon?: string;
}
