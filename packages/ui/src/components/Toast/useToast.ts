/**
 * useToast.ts — composable service for programmatic toast notifications.
 *
 * Design §6.7: "Toast — transient feedback, top-right, auto-dismiss 4s
 * (errors 8s, persistent option). variant, title, description, action?."
 *
 * Usage:
 *   const toast = useToast();
 *   toast.show({ variant: 'success', title: 'Guía creada' });
 *
 * The composable exposes a reactive list of active toasts and methods
 * to show/dismiss them. The `ToastContainer` component reads from this
 * same reactive state to render the stack.
 */

import { ref } from 'vue';

import type { ToastInstance, ToastOptions, ToastVariant } from './types.js';

/** Default durations per variant (ms). */
const DEFAULT_DURATION: Record<ToastVariant, number> = {
  info: 4000,
  success: 4000,
  warning: 4000,
  error: 8000,
};

let idCounter = 0;

/** Shared reactive state — singleton across all `useToast()` calls. */
const toasts = ref<ToastInstance[]>([]);

/** Maximum number of visible toasts at once. */
const MAX_TOASTS = 5;

export function useToast() {
  /**
   * Show a new toast notification.
   * Returns the toast id for programmatic dismissal.
   */
  function show(options: ToastOptions): string {
    const variant = options.variant ?? 'info';
    const duration = options.duration ?? DEFAULT_DURATION[variant];

    const id = `toast-${++idCounter}`;

    const instance: ToastInstance = {
      id,
      variant,
      title: options.title,
      description: options.description,
      duration,
      actionLabel: options.actionLabel,
      onAction: options.onAction,
    };

    toasts.value = [...toasts.value, instance].slice(-MAX_TOASTS);

    return id;
  }

  /** Dismiss a toast by id. */
  function dismiss(id: string): void {
    toasts.value = toasts.value.filter((t) => t.id !== id);
  }

  /** Dismiss all active toasts. */
  function dismissAll(): void {
    toasts.value = [];
  }

  return {
    /** Reactive list of active toasts. */
    toasts,
    show,
    dismiss,
    dismissAll,
  };
}
