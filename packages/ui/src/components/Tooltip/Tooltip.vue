<script setup lang="ts">
/**
 * Tooltip.vue — short hint on hover/focus (design §6.7, task 11.25).
 *
 * Built on Reka-UI's Tooltip primitive which provides:
 *   - role="tooltip" with aria-describedby on the trigger
 *   - Keyboard accessible (shows on focus, hides on blur/Escape)
 *   - Configurable open/close delays
 *   - Portal rendering (avoids z-index/overflow issues)
 *   - Collision-aware positioning with auto-flip
 *
 * Token usage:
 *   - Background uses `--color-surface-inverted` (dark bg for contrast).
 *   - Text uses `--color-text-on-inverted`.
 *   - Border radius uses `--radius-sm`.
 *   - Padding uses `--space-1` / `--space-2`.
 *   - Typography uses `--font-size-xs`.
 *   - Animation uses `--motion-duration-fast` and `--motion-ease-standard`.
 *
 * A11y (req 26.2, 26.6):
 *   - Reka-UI handles role="tooltip" and aria-describedby linking.
 *   - Tooltip shows on focus for keyboard users.
 *   - Escape key dismisses the tooltip.
 *
 * Constraints:
 *   - Keep tooltip text short (≤10 words per design §6.7).
 *   - For longer explanations, use HelperText instead.
 */

import {
  TooltipArrow,
  TooltipContent,
  TooltipPortal,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
} from 'reka-ui';
import type { TooltipPlacement } from './types.js';

interface Props {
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

withDefaults(defineProps<Props>(), {
  content: undefined,
  placement: 'top',
  delayDuration: 400,
  closeDelay: 0,
  usePortal: true,
  open: undefined,
  defaultOpen: false,
});
</script>

<template>
  <TooltipProvider :delay-duration="delayDuration">
    <TooltipRoot :open="open" :default-open="defaultOpen">
      <TooltipTrigger as-child>
        <slot />
      </TooltipTrigger>

      <TooltipPortal :disabled="!usePortal" force-mount>
        <TooltipContent
          class="tooltip-content"
          :side="placement"
          :side-offset="6"
          :avoid-collisions="true"
        >
          <slot name="content">{{ content }}</slot>
          <TooltipArrow class="tooltip-arrow" :width="8" :height="4" />
        </TooltipContent>
      </TooltipPortal>
    </TooltipRoot>
  </TooltipProvider>
</template>

<style scoped>
.tooltip-content {
  z-index: 100;
  max-width: 240px;
  padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem);
  background: var(--color-surface-inverted, #1f2937);
  color: var(--color-text-on-inverted, #ffffff);
  font-family: var(--font-family-sans, sans-serif);
  font-size: var(--font-size-xs, 0.75rem);
  line-height: var(--line-height-normal, 1.5);
  border-radius: var(--radius-sm, 0.25rem);
  box-shadow: var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.1));
  user-select: none;
  animation: tooltip-fade-in var(--motion-duration-fast, 150ms) var(--motion-ease-standard, ease);
}

.tooltip-arrow {
  fill: var(--color-surface-inverted, #1f2937);
}

@keyframes tooltip-fade-in {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
</style>
