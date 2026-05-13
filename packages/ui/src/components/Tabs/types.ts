/**
 * Tabs public types (design §6.7).
 *
 * Kept in a sibling `.ts` file so consumers can import the types
 * without pulling in the Vue SFC runtime. The barrel `./index.ts`
 * re-exports these verbatim.
 */

/** Visual style of the tab bar. */
export type TabsVariant = 'underline' | 'pill';

/** A single tab item definition. */
export interface TabItem {
  /** Unique value identifying this tab (used as v-model value). */
  value: string;
  /** Human-readable label displayed in the tab trigger. */
  label: string;
  /** Optional badge text (e.g. count) shown beside the label. */
  badge?: string;
  /** When `true`, the tab trigger is visible but non-interactive. */
  disabled?: boolean;
}

/** Props accepted by the `Tabs` component. */
export interface TabsProps {
  /** The list of tab items to render. */
  items: TabItem[];
  /** Controlled active tab value (v-model). */
  modelValue?: string;
  /** Default active tab when uncontrolled. Defaults to first non-disabled item. */
  defaultValue?: string;
  /** Visual style: `'underline'` for page tabs, `'pill'` for inline filters. Defaults to `'underline'`. */
  variant?: TabsVariant;
}
