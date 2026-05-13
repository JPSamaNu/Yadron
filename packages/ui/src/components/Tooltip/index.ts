/**
 * Tooltip barrel — re-exports the `Tooltip` component and its types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Tooltip } from '@yadron/ui';
 *   import type { TooltipProps, TooltipPlacement } from '@yadron/ui';
 *
 * See design §6.7 and task 11.25.
 */

export { default as Tooltip } from './Tooltip.vue';
export type { TooltipProps, TooltipPlacement } from './types.js';
