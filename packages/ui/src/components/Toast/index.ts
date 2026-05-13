/**
 * Toast barrel — re-exports the Toast components, composable, and types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Toast, ToastContainer, useToast, type ToastVariant } from '@yadron/ui';
 *
 * Covers requirement 31.1 (MVP component vocabulary) and design §6.7.
 */

export { default as Toast } from './Toast.vue';
export { default as ToastContainer } from './ToastContainer.vue';
export { useToast } from './useToast.js';
export type {
  ToastVariant,
  ToastOptions,
  ToastInstance,
  ToastProps,
} from './types.js';
