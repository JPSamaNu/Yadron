<script setup lang="ts">
/**
 * Popover.vue — accessible floating content panel (design §6.7, task 11.26).
 *
 * Built on Reka-UI's Popover primitive which provides:
 *   - Focus trap (keyboard focus stays within the popover content)
 *   - Portal rendering (avoids z-index/overflow issues)
 *   - ESC key dismissal
 *   - Outside click dismissal (configurable)
 *   - ARIA popover semantics
 *
 * Token usage:
 *   - Content panel uses `--color-surface-base`, `--radius-md`, `--shadow-md`.
 *   - Spacing uses `--space-*` tokens for padding.
 *   - Animation uses `--motion-duration-fast` and `--motion-ease-standard`.
 *
 * A11y (req 26.2, 26.6):
 *   - Reka-UI handles aria-expanded on trigger, aria-controls linking.
 *   - Focus trap ensures keyboard users can navigate within the popover.
 *   - Focus returns to the trigger element on close.
 *   - ESC key closes the popover.
 *
 * Constraints:
 *   - Placement: top, bottom, left, right (default: bottom).
 *   - Close on outside click is configurable (default: true).
 *   - Portal rendering is configurable for test environments.
 */

import {
  PopoverClose,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from 'reka-ui';
import type { PopoverPlacement } from './types.js';

interface Props {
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

const props = withDefaults(defineProps<Props>(), {
  open: undefined,
  placement: 'bottom',
  closeOnOutsideClick: true,
  usePortal: true,
});

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
}>();

function onOpenChange(value: boolean) {
  emit('update:open', value);
}

function onInteractOutside(event: Event) {
  if (!props.closeOnOutsideClick) {
    event.preventDefault();
  }
}

function onEscapeKeyDown(_event: KeyboardEvent) {
  // Allow default behavior — Reka-UI will close the popover.
  // This handler exists for future extensibility (e.g., preventing close).
}
</script>

<template>
  <PopoverRoot
    :open="open"
    @update:open="onOpenChange"
  >
    <PopoverTrigger as-child>
      <slot name="trigger" />
    </PopoverTrigger>

    <PopoverPortal :disabled="!usePortal" force-mount>
      <PopoverContent
        class="popover-content"
        :side="placement"
        :side-offset="8"
        :trap-focus="true"
        @interact-outside="onInteractOutside"
        @escape-key-down="onEscapeKeyDown"
      >
        <slot />

        <PopoverClose
          v-if="$slots.close"
          as-child
        >
          <slot name="close" />
        </PopoverClose>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.popover-content {
  background: var(--color-surface-base);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  padding: var(--space-4);
  min-width: 12rem;
  max-width: 20rem;
  z-index: 50;
  animation: popover-fade-in var(--motion-duration-fast, 120ms) var(--motion-ease-standard, ease);
}

.popover-content:focus {
  outline: none;
}

@keyframes popover-fade-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
