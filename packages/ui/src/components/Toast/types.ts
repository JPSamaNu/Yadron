/**
 * Toast public types (design §6.7, requirement 31.1).
 *
 * Kept in a sibling `.ts` file so the package barrel can re-export
 * these literal unions without relying on the Vue SFC shim.
 */

/** Semantic variant controlling color and default auto-dismiss duration. */
export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

/** Options accepted by `useToast().show()`. */
export interface ToastOptions {
  /** Semantic variant. Defaults to `'info'`. */
  variant?: ToastVariant;
  /** Short headline. Required. */
  title: string;
  /** Optional longer description below the title. */
  description?: string;
  /**
   * Auto-dismiss duration in milliseconds.
   * Defaults to 4000ms (8000ms for `error` variant).
   * Set to `0` for persistent (no auto-dismiss).
   */
  duration?: number;
  /** Optional action button label. When provided, the action slot renders. */
  actionLabel?: string;
  /** Callback invoked when the action button is clicked. */
  onAction?: () => void;
}

/** Internal representation of an active toast instance. */
export interface ToastInstance {
  /** Unique identifier for this toast. */
  id: string;
  /** Semantic variant. */
  variant: ToastVariant;
  /** Short headline. */
  title: string;
  /** Optional longer description. */
  description?: string;
  /** Auto-dismiss duration in ms. 0 = persistent. */
  duration: number;
  /** Optional action button label. */
  actionLabel?: string;
  /** Callback for the action button. */
  onAction?: () => void;
}

/** Props for the individual Toast component. */
export interface ToastProps {
  /** Unique identifier. */
  id: string;
  /** Semantic variant. */
  variant?: ToastVariant;
  /** Short headline. */
  title: string;
  /** Optional longer description. */
  description?: string;
  /** Auto-dismiss duration in ms. 0 = persistent. */
  duration?: number;
  /** Optional action button label. */
  actionLabel?: string;
}
