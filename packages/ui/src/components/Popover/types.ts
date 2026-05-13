/**
 * Popover public types (design §6.7).
 *
 * Kept in a sibling `.ts` file so consumers can import the types
 * without pulling in the Vue SFC runtime. The barrel `./index.ts`
 * re-exports these verbatim.
 */

/** Placement options for the popover content relative to the trigger. */
export type PopoverPlacement = 'top' | 'bottom' | 'left' | 'right';

/** Props accepted by the `Popover` component. */
export interface PopoverProps {
  /**
   * Controlled open state (v-model:open).
   * When `true`, the popover is visible.
   */
  open?: boolean;

  /**
   * Preferred placement of the popover content relative to the trigger.
   * @default 'bottom'
   */
  placement?: PopoverPlacement;

  /**
   * Whether clicking outside the popover content closes it.
   * @default true
   */
  closeOnOutsideClick?: boolean;

  /**
   * Whether to render the popover content in a portal (teleported to body).
   * Defaults to `true`. Set to `false` in test environments where
   * Teleport doesn't work reliably.
   * @default true
   */
  usePortal?: boolean;
}
