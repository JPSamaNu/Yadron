<script setup lang="ts">
/**
 * Drawer.vue — right-side slide-over panel (design §6.7, task 11.21).
 *
 * Built on Reka-UI's Dialog primitive for focus trap, portal rendering,
 * and accessible overlay semantics. Slides in from the right edge with
 * a configurable width (default 400px, max 80vw).
 *
 * Token usage:
 *   - Panel background: `--color-surface-base`
 *   - Overlay: `--color-overlay` (semi-transparent backdrop)
 *   - Border radius: `--radius-lg` (left corners only)
 *   - Spacing: `--space-*` for header/body/footer padding
 *   - Motion: `--motion-duration-normal`, `--motion-ease-standard`
 *   - Shadow: `--shadow-lg` for panel elevation
 *
 * Slots:
 *   - `header` — custom header content (replaces default title + close)
 *   - `default` — body content (scrollable)
 *   - `footer` — sticky footer content
 *
 * A11y:
 *   - Reka-UI Dialog handles focus trap and ARIA dialog role.
 *   - Title linked via `aria-labelledby` (DialogTitle).
 *   - ESC closes when `closable` is true.
 *   - Close button has `aria-label="Cerrar"`.
 */

import { computed } from 'vue';
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui';
import { Icon } from '../Icon/index.js';
import type { DrawerProps } from './types.js';

const props = withDefaults(defineProps<DrawerProps>(), {
  open: false,
  title: undefined,
  width: '400px',
  closable: true,
  closeOnBackdrop: true,
  usePortal: true,
});

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
}>();

/**
 * Intercept open state changes from Reka-UI's DialogRoot.
 * When `closable` is false, we block any attempt to close the dialog
 * that originates from the Dialog primitive (ESC, outside click).
 */
function handleOpenChange(value: boolean) {
  if (!value && !props.closable) {
    // Block close when not closable
    return;
  }
  emit('update:open', value);
}

function handleOverlayClick() {
  if (props.closable && props.closeOnBackdrop) {
    emit('update:open', false);
  }
}

function handleEscapeKeyDown(event: KeyboardEvent) {
  if (!props.closable) {
    event.preventDefault();
  }
}

/**
 * Prevent outside pointer interactions from closing the dialog
 * when closable is false or closeOnBackdrop is false.
 */
function handlePointerDownOutside(event: Event) {
  if (!props.closable || !props.closeOnBackdrop) {
    event.preventDefault();
  }
}

/**
 * Prevent interact-outside from closing the dialog
 * when closable is false or closeOnBackdrop is false.
 */
function handleInteractOutside(event: Event) {
  if (!props.closable || !props.closeOnBackdrop) {
    event.preventDefault();
  }
}

const panelStyle = computed(() => ({
  width: props.width,
}));
</script>

<template>
  <DialogRoot
    :open="open"
    @update:open="handleOpenChange"
  >
    <DialogPortal v-if="usePortal">
      <DialogOverlay class="drawer-overlay" @click="handleOverlayClick" />
      <DialogContent
        class="drawer-panel"
        :style="panelStyle"
        @escape-key-down="handleEscapeKeyDown"
        @pointer-down-outside="handlePointerDownOutside"
        @interact-outside="handleInteractOutside"
      >
        <header class="drawer-header">
          <slot name="header">
            <DialogTitle v-if="title" class="drawer-title">
              {{ title }}
            </DialogTitle>
            <DialogClose
              v-if="closable"
              class="drawer-close"
              aria-label="Cerrar"
            >
              <Icon name="X" size="sm" />
            </DialogClose>
          </slot>
        </header>

        <div class="drawer-body">
          <slot />
        </div>

        <footer v-if="$slots.footer" class="drawer-footer">
          <slot name="footer" />
        </footer>
      </DialogContent>
    </DialogPortal>

    <template v-else>
      <DialogOverlay class="drawer-overlay" @click="handleOverlayClick" />
      <DialogContent
        class="drawer-panel"
        :style="panelStyle"
        @escape-key-down="handleEscapeKeyDown"
        @pointer-down-outside="handlePointerDownOutside"
        @interact-outside="handleInteractOutside"
      >
        <header class="drawer-header">
          <slot name="header">
            <DialogTitle v-if="title" class="drawer-title">
              {{ title }}
            </DialogTitle>
            <DialogClose
              v-if="closable"
              class="drawer-close"
              aria-label="Cerrar"
            >
              <Icon name="X" size="sm" />
            </DialogClose>
          </slot>
        </header>

        <div class="drawer-body">
          <slot />
        </div>

        <footer v-if="$slots.footer" class="drawer-footer">
          <slot name="footer" />
        </footer>
      </DialogContent>
    </template>
  </DialogRoot>
</template>

<style scoped>
.drawer-overlay {
  position: fixed;
  inset: 0;
  background: var(--color-overlay, rgba(0, 0, 0, 0.5));
  z-index: 40;
  animation: drawer-fade-in var(--motion-duration-normal, 200ms) var(--motion-ease-standard, ease);
}

.drawer-panel {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  max-width: 80vw;
  display: flex;
  flex-direction: column;
  background: var(--color-surface-base);
  border-radius: var(--radius-lg) 0 0 var(--radius-lg);
  box-shadow: var(--shadow-lg);
  z-index: 50;
  animation: drawer-slide-in var(--motion-duration-normal, 200ms) var(--motion-ease-standard, ease);
}

.drawer-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  border-bottom: 0.0625rem solid var(--color-border-subtle);
  flex-shrink: 0;
}

.drawer-title {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
  line-height: var(--line-height-snug);
  color: var(--color-text-primary);
}

.drawer-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-1);
  margin-left: auto;
  border: none;
  background: transparent;
  border-radius: var(--radius-md);
  color: var(--color-text-muted);
  cursor: pointer;
  transition: background-color var(--motion-duration-fast, 100ms) var(--motion-ease-standard, ease);
}

.drawer-close:hover {
  background: var(--color-surface-subtle);
  color: var(--color-text-primary);
}

.drawer-close:focus-visible {
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: 0.0625rem;
}

.drawer-body {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-5);
}

.drawer-footer {
  flex-shrink: 0;
  padding: var(--space-4) var(--space-5);
  border-top: 0.0625rem solid var(--color-border-subtle);
}

@keyframes drawer-slide-in {
  from {
    transform: translateX(100%);
  }
  to {
    transform: translateX(0);
  }
}

@keyframes drawer-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
</style>
