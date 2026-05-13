/**
 * Tooltip public types (design §6.7).
 *
 * Kept in a sibling `.ts` file so consumers can import the types
 * without pulling in the Vue SFC runtime. The barrel `./index.ts`
 * re-exports these verbatim.
 */

/** Allowed placement sides for the tooltip content. */
export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

/** Props accepted by the `Tooltip` component. */
export interface TooltipProps {
  /**
   * Text content to display in the tooltip.
   * Can also be provided via the `content` slot for richer markup.
   */
  content?: string;

  /**
   * Preferred placement of the tooltip relative to the trigger.
   * Reka-UI will auto-flip if there isn't enough space.
   * @default 'top'
   */
  placement?: TooltipPlacement;

  /**
   * Delay in milliseconds before the tooltip opens on hover/focus.
   * Design spec: 400ms open delay.
   * @default 400
   */
  delayDuration?: number;

  /**
   * Delay in milliseconds before the tooltip closes after leaving.
   * Design spec: 0ms close delay.
   * @default 0
   */
  closeDelay?: number;

  /**
   * Whether to render the tooltip content in a portal (teleported to body).
   * Defaults to `true`. Set to `false` in test environments.
   * @default true
   */
  usePortal?: boolean;

  /**
   * Controlled open state. When provided, the tooltip visibility is
   * controlled externally. Useful for programmatic control and testing.
   * When `undefined`, the tooltip manages its own open state via
   * hover/focus interactions.
   */
  open?: boolean;

  /**
   * Whether the tooltip starts open by default (uncontrolled mode).
   * @default false
   */
  defaultOpen?: boolean;
}
