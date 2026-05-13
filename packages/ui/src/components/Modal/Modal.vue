<script setup lang="ts">
/**
 * Modal.vue — accessible blocking dialog (design §6.7, task 11.20).
 *
 * Built on Reka-UI's Dialog primitive which provides:
 *   - Focus trap (keyboard focus stays within the modal)
 *   - Portal rendering (avoids z-index/overflow issues)
 *   - ESC key dismissal (configurable)
 *   - Backdrop click dismissal (configurable)
 *   - ARIA dialog semantics (role="dialog", aria-labelledby, aria-describedby)
 *
 * Token usage:
 *   - Overlay uses `--color-overlay` (semi-transparent backdrop).
 *   - Content panel uses `--color-surface-base`, `--radius-lg`, `--shadow-lg`.
 *   - Spacing uses `--space-*` tokens for padding and gaps.
 *   - Typography uses `--font-*` tokens.
 *   - Animation uses `--motion-duration-normal` and `--motion-ease-standard`.
 *
 * A11y (req 26.2, 26.6):
 *   - Reka-UI handles role="dialog", aria-modal, aria-labelledby, aria-describedby.
 *   - Focus trap ensures keyboard users cannot tab outside the modal.
 *   - Focus returns to the trigger element on close.
 *   - Close button has aria-label for screen readers.
 *
 * Constraints:
 *   - Never more than one modal visible at a time (enforced by usage, not component).
 *   - Max width 560px, centered vertically and horizontally.
 */

import { computed } from 'vue';
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui';
import { Icon } from '../Icon/index.js';

interface Props {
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

const props = withDefaults(defineProps<Props>(), {
  open: undefined,
  title: undefined,
  description: undefined,
  unclosable: false,
  usePortal: true,
});

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
}>();

/**
 * Reka-UI Dialog uses `onInteractOutside` and `onEscapeKeyDown`
 * events that can be prevented to block dismissal.
 */
function onInteractOutside(event: Event) {
  if (props.unclosable) {
    event.preventDefault();
  }
}

function onEscapeKeyDown(event: KeyboardEvent) {
  if (props.unclosable) {
    event.preventDefault();
  }
}

function onOpenChange(value: boolean) {
  // When unclosable, block any attempt to close the modal.
  // Only forward the event if it's opening or if unclosable is false.
  if (!value && props.unclosable) {
    return;
  }
  emit('update:open', value);
}

const hasTitle = computed(() => props.title !== undefined);
</script>

<template>
  <DialogRoot
    :open="open"
    @update:open="onOpenChange"
  >
    <slot name="trigger" />

    <DialogPortal :disabled="!usePortal" force-mount>
      <DialogOverlay class="modal-overlay" />
      <DialogContent
        class="modal-content"
        @interact-outside="onInteractOutside"
        @escape-key-down="onEscapeKeyDown"
      >
        <header class="modal-header">
          <div class="modal-header__text">
            <DialogTitle v-if="hasTitle || $slots.title" class="modal-title">
              <slot name="title">{{ title }}</slot>
            </DialogTitle>
            <DialogDescription v-if="description || $slots.description" class="modal-description">
              <slot name="description">{{ description }}</slot>
            </DialogDescription>
          </div>
          <DialogClose
            v-if="!unclosable"
            class="modal-close"
            aria-label="Cerrar"
          >
            <Icon name="X" size="sm" />
          </DialogClose>
        </header>

        <div class="modal-body">
          <slot />
        </div>

        <footer v-if="$slots.footer" class="modal-footer">
          <slot name="footer" />
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: var(--color-overlay, rgba(0, 0, 0, 0.5));
  z-index: 50;
  animation: modal-fade-in var(--motion-duration-normal, 200ms) var(--motion-ease-standard, ease);
}

.modal-content {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  z-index: 51;
  width: calc(100% - var(--space-6, 1.5rem) * 2);
  max-width: 560px;
  max-height: calc(100vh - var(--space-8, 2rem) * 2);
  display: flex;
  flex-direction: column;
  background: var(--color-surface-base);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  animation: modal-scale-in var(--motion-duration-normal, 200ms) var(--motion-ease-standard, ease);
}

.modal-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-5) var(--space-5) 0;
}

.modal-header__text {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.modal-title {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
  line-height: var(--line-height-snug);
  color: var(--color-text-primary);
  margin: 0;
}

.modal-description {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--color-text-muted);
  margin: 0;
}

.modal-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: var(--space-8);
  height: var(--space-8);
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  transition: background-color var(--motion-duration-fast) var(--motion-ease-standard);
}

.modal-close:hover {
  background: var(--color-surface-subtle);
  color: var(--color-text-primary);
}

.modal-close:focus-visible {
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: 0.0625rem;
}

.modal-body {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-5);
}

.modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-3);
  padding: 0 var(--space-5) var(--space-5);
}

@keyframes modal-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes modal-scale-in {
  from {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0.95);
  }
  to {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}
</style>
