<script setup lang="ts">
  /**
   * Alert.vue — inline feedback block (design §6.7, requirement 31.1, 39.2).
   *
   * Used for persistent, non-transient messages such as:
   *   - form validation summaries
   *   - system status banners ("Mantenimiento programado")
   *   - action confirmations that need to stay visible
   *
   * Never used for transient feedback — use Toast for that (design §6.7).
   *
   * Styling is anchored entirely on the alias token layer:
   *   - feedback variants use `--color-feedback-<variant>-bg|fg` so
   *     light/dark themes resolve automatically.
   *   - spacing uses the 4px-based scale (`--space-*`).
   *   - border-radius uses `--radius-md`.
   *   - typography uses `--font-*` tokens.
   *
   * Accessibility:
   *   - `role="alert"` for error/warning (assertive live region)
   *   - `role="status"` for info/success (polite live region)
   *   - dismiss button has `aria-label` for screen readers
   */
  import { computed } from 'vue';

  import Icon from '../Icon/Icon.vue';
  import type { AlertProps, AlertVariant } from './types.js';

  const props = withDefaults(defineProps<AlertProps>(), {
    variant: 'info',
    title: undefined,
    dismissible: false,
    icon: undefined,
  });

  const emit = defineEmits<{
    dismiss: [];
  }>();

  /** Default icon per variant when no custom icon is provided. */
  const DEFAULT_ICONS: Record<AlertVariant, string> = {
    info: 'Info',
    success: 'CheckCircle',
    warning: 'AlertTriangle',
    error: 'XCircle',
  };

  const resolvedIcon = computed(() => props.icon ?? DEFAULT_ICONS[props.variant]);

  /** error/warning → assertive `alert`; info/success → polite `status`. */
  const ariaRole = computed(() =>
    props.variant === 'error' || props.variant === 'warning' ? 'alert' : 'status',
  );

  const classes = computed(() => ['alert', `alert--${props.variant}`]);
</script>

<template>
  <div :class="classes" :role="ariaRole">
    <Icon :name="resolvedIcon" size="md" class="alert-icon" />

    <div class="alert-content">
      <p v-if="title" class="alert-title">{{ title }}</p>
      <div class="alert-body">
        <slot />
      </div>
    </div>

    <button
      v-if="dismissible"
      type="button"
      class="alert-dismiss"
      aria-label="Cerrar alerta"
      @click="emit('dismiss')"
    >
      <Icon name="X" size="sm" />
    </button>
  </div>
</template>

<style scoped>
  .alert {
    display: flex;
    align-items: flex-start;
    gap: var(--space-3);
    padding: var(--space-4);
    border-radius: var(--radius-md);
    font-family: var(--font-family-sans);
    line-height: var(--line-height-normal);
  }

  /* ── variants ──────────────────────────────────────────────────────── */

  .alert--info {
    background-color: var(--color-feedback-info-bg);
    color: var(--color-feedback-info-fg);
  }

  .alert--success {
    background-color: var(--color-feedback-success-bg);
    color: var(--color-feedback-success-fg);
  }

  .alert--warning {
    background-color: var(--color-feedback-warning-bg);
    color: var(--color-feedback-warning-fg);
  }

  .alert--error {
    background-color: var(--color-feedback-error-bg);
    color: var(--color-feedback-error-fg);
  }

  /* ── icon ───────────────────────────────────────────────────────────── */

  .alert-icon {
    flex-shrink: 0;
    margin-top: var(--space-1);
  }

  /* ── content ────────────────────────────────────────────────────────── */

  .alert-content {
    flex: 1;
    min-width: 0;
  }

  .alert-title {
    margin: 0 0 var(--space-1) 0;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-semibold);
  }

  .alert-body {
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-regular);
  }

  /* ── dismiss button ─────────────────────────────────────────────────── */

  .alert-dismiss {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-1);
    border: none;
    border-radius: var(--radius-sm);
    background: transparent;
    color: currentColor;
    cursor: pointer;
    opacity: 0.7;
    transition: opacity var(--motion-duration-fast) var(--motion-easing-default);
  }

  .alert-dismiss:hover {
    opacity: 1;
  }

  .alert-dismiss:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
    opacity: 1;
  }
</style>
