/**
 * Drawer public types (design §6.7, task 11.21).
 *
 * Kept in a sibling `.ts` file so consumers can import the types
 * without pulling in the Vue SFC runtime. The barrel `./index.ts`
 * re-exports these verbatim.
 */

/** Props accepted by the `Drawer` component. */
export interface DrawerProps {
  /**
   * Controlled open state (v-model:open).
   * When `true`, the drawer is visible and focus-trapped.
   */
  open?: boolean;
  /**
   * Title displayed in the drawer header.
   * Also used as the accessible `aria-labelledby` source.
   */
  title?: string;
  /**
   * Width of the drawer panel. Accepts any CSS width value.
   * Clamped to `max-width: 80vw` via CSS.
   * @default '400px'
   */
  width?: string;
  /**
   * Whether the drawer can be closed by the user (ESC key, backdrop click,
   * close button). When `false`, only programmatic state changes close it.
   * @default true
   */
  closable?: boolean;
  /**
   * Whether clicking the backdrop overlay closes the drawer.
   * Only effective when `closable` is also `true`.
   * @default true
   */
  closeOnBackdrop?: boolean;
  /**
   * Whether to render the drawer content in a portal (teleported to body).
   * Defaults to `true` for production use (avoids overflow clipping).
   * Set to `false` in test environments where Teleport doesn't work.
   * @default true
   */
  usePortal?: boolean;
}
