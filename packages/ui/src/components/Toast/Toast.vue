<script setup lang="ts">
  /**
   * Toast.vue — individual toast notification (design §6.7, requirement 31.1).
   *
   * Features:
   *   - Variants: info, success, warning, error
   *   - Title + optional description
   *   - Auto-dismiss timer (4s default, 8s for errors)
   *   - Timer pauses on hover
   *   - Optional action button
   *   - Close button
   *   - Slide-in animation from top-right
   *   - Uses design tokens exclusively
   */
  import { onBeforeUnmount, onMounted, ref } from 'vue';

  import Icon from '../Icon/Icon.vue';
  import type { ToastProps } from './types.js';

  const props = withDefaults(defineProps<ToastProps>(), {
    variant: 'info',
    description: undefined,
    duration: 4000,
    actionLabel: undefined,
  });

  const emit = defineEmits<{
    close: [id: string];
    action: [id: string];
  }>();

  /** Icon name per variant. */
  const VARIANT_ICONS: Record<string, string> = {
    info: 'Info',
    success: 'CheckCircle',
    warning: 'AlertTriangle',
    error: 'XCircle',
  };

  const isVisible = ref(false);
  const isPaused = ref(false);

  let timer: ReturnType<typeof setTimeout> | null = null;
  let remaining = props.duration;
  let startTime = 0;

  function startTimer() {
    if (props.duration <= 0 || remaining <= 0) return;
    startTime = Date.now();
    timer = setTimeout(() => {
      close();
    }, remaining);
  }

  function pauseTimer() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
      remaining -= Date.now() - startTime;
      if (remaining < 0) remaining = 0;
    }
    isPaused.value = true;
  }

  function resumeTimer() {
    isPaused.value = false;
    startTimer();
  }

  function close() {
    isVisible.value = false;
    // Allow exit animation to complete before emitting
    setTimeout(() => {
      emit('close', props.id);
    }, 200);
  }

  function handleAction() {
    emit('action', props.id);
  }

  function handleMouseEnter() {
    pauseTimer();
  }

  function handleMouseLeave() {
    resumeTimer();
  }

  onMounted(() => {
    // Trigger slide-in animation on next tick
    setTimeout(() => {
      isVisible.value = true;
    }, 0);
    startTimer();
  });

  onBeforeUnmount(() => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  });
</script>

<template>
  <div
    :class="[
      'toast',
      `toast--${variant}`,
      { 'toast--visible': isVisible },
    ]"
    role="alert"
    aria-live="assertive"
    aria-atomic="true"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
  >
    <div class="toast-icon">
      <Icon :name="VARIANT_ICONS[variant]" size="sm" />
    </div>

    <div class="toast-content">
      <p class="toast-title">{{ title }}</p>
      <p v-if="description" class="toast-description">{{ description }}</p>
      <button
        v-if="actionLabel"
        class="toast-action"
        type="button"
        @click="handleAction"
      >
        {{ actionLabel }}
      </button>
    </div>

    <button
      class="toast-close"
      type="button"
      aria-label="Cerrar notificación"
      @click="close"
    >
      <Icon name="X" size="sm" />
    </button>
  </div>
</template>

<style scoped>
  .toast {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    padding: var(--space-4);
    border-radius: var(--radius-lg);
    background-color: var(--color-surface-elevated);
    box-shadow: var(--elevation-md);
    width: 22rem;
    max-width: calc(100vw - var(--space-8));
    pointer-events: auto;
    transform: translateX(calc(100% + var(--space-4)));
    opacity: 0;
    transition:
      transform var(--motion-duration-normal) var(--motion-easing-decelerate),
      opacity var(--motion-duration-normal) var(--motion-easing-decelerate);
  }

  .toast--visible {
    transform: translateX(0);
    opacity: 1;
  }

  /* ── variant border accent ─────────────────────────────────────────── */

  .toast--info {
    border-left: 3px solid var(--color-feedback-info-fg);
  }

  .toast--success {
    border-left: 3px solid var(--color-feedback-success-fg);
  }

  .toast--warning {
    border-left: 3px solid var(--color-feedback-warning-fg);
  }

  .toast--error {
    border-left: 3px solid var(--color-feedback-error-fg);
  }

  /* ── icon ──────────────────────────────────────────────────────────── */

  .toast-icon {
    flex-shrink: 0;
    margin-top: var(--space-1);
  }

  .toast--info .toast-icon {
    color: var(--color-feedback-info-fg);
  }

  .toast--success .toast-icon {
    color: var(--color-feedback-success-fg);
  }

  .toast--warning .toast-icon {
    color: var(--color-feedback-warning-fg);
  }

  .toast--error .toast-icon {
    color: var(--color-feedback-error-fg);
  }

  /* ── content ───────────────────────────────────────────────────────── */

  .toast-content {
    flex: 1;
    min-width: 0;
  }

  .toast-title {
    margin: 0;
    font-family: var(--font-family-sans);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-semibold);
    color: var(--color-text-primary);
    line-height: var(--line-height-normal);
  }

  .toast-description {
    margin: var(--space-1) 0 0;
    font-family: var(--font-family-sans);
    font-size: var(--font-size-xs);
    color: var(--color-text-secondary);
    line-height: var(--line-height-normal);
  }

  .toast-action {
    display: inline-block;
    margin-top: var(--space-2);
    padding: 0;
    border: none;
    background: none;
    font-family: var(--font-family-sans);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-semibold);
    color: var(--color-primary-600);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .toast-action:hover {
    color: var(--color-primary-700);
  }

  .toast-action:focus-visible {
    outline: 2px solid var(--color-primary-500);
    outline-offset: 2px;
    border-radius: var(--radius-sm);
  }

  /* ── close button ──────────────────────────────────────────────────── */

  .toast-close {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    padding: 0;
    border: none;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--color-text-tertiary);
    cursor: pointer;
    transition: color var(--motion-duration-fast) var(--motion-easing-standard);
  }

  .toast-close:hover {
    color: var(--color-text-primary);
  }

  .toast-close:focus-visible {
    outline: 2px solid var(--color-primary-500);
    outline-offset: 2px;
  }
</style>
