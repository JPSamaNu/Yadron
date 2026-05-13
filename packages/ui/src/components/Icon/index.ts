/**
 * Icon barrel — re-exports the `Icon` component plus its size types.
 *
 * Feature code imports from `@yadron/ui`:
 *
 *   import { Icon } from '@yadron/ui';
 *
 * and never from `lucide-vue-next` directly (req 31.5, design §6.6).
 */

export { default as Icon } from './Icon.vue';
export { ICON_SIZE_PX, type IconSize } from './sizes.js';
