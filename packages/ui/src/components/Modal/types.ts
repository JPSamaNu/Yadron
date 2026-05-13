/**
 * Modal public types (design §6.7).
 *
 * Kept in a sibling `.ts` file so consumers can import the types
 * without pulling in the Vue SFC runtime. The barrel `./index.ts`
 * re-exports these verbatim.
 */

/** Props accepted by the `Modal` component. */
export interface ModalProps {
  /**
   * Controlled open state (v-model:open).
   * When `true`, the modal is visible.
   */
  open?: boolean;

  /**
   * Modal title displayed in the header.
   * Can also be provided via the `title` slot for richer content.
   */
  title?: string;

  /**
   * Optional description text rendered below the title.
   * Can also be provided via the `description` slot.
   */
  description?: string;

  /**
   * When `true`, the modal cannot be dismissed via ESC key or
   * backdrop click. The close button is also hidden.
   * Useful for mandatory confirmations or in-progress operations.
   */
  unclosable?: boolean;

  /**
   * Whether to render the modal content in a portal (teleported to body).
   * Defaults to `true`. Set to `false` in test environments where
   * Teleport doesn't work reliably.
   */
  usePortal?: boolean;
}
