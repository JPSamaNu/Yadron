<script setup lang="ts">
  /**
   * Chip.vue — interactive filter/selection token (design §6.7, task 11.16).
   *
   * Used on the quoting screen for active filters and in the backoffice
   * for multi-select filter strips. Supports two interaction modes:
   *
   *   - **Dismissible** — shows an × button; emits `dismiss` on click.
   *   - **Selectable** — toggles `selected` state; emits `select` with
   *     the new boolean value.
   *
   * Both modes can coexist. When `disabled`, all interactions are blocked.
   *
   * Accessibility:
   *   - Non-interactive chips render as a plain `<span>`.
   *   - Selectable chips render as `<button>` with `aria-pressed`.
   *   - Dismissible-only chips render as `<span>` with an internal
   *     dismiss `<button>` carrying an accessible label.
   *   - The dismiss button stops propagation so it doesn't trigger
   *     the select toggle.
   *
   * Styling uses design tokens exclusively (--color-*, --space-*,
   * --radius-*, --font-*, --motion-*).
   */
  import { computed } from 'vue';

  import Icon from '../Icon/Icon.vue';
  import type { ChipProps } from './types';

  const props = withDefaults(defineProps<ChipProps>(), {
    variant: 'filled',
    dismissible: false,
    selectable: false,
    selected: false,
    disabled: false,
    icon: undefined,
  });

  const emit = defineEmits<{
    dismiss: [];
    select: [selected: boolean];
  }>();

  const isInteractive = computed(() => props.selectable && !props.disabled);

  /** Render as button when selectable (even if disabled, for proper disabled attr). */
  const isButton = computed(() => props.selectable);

  const classes = computed(() => [
    'chip',
    `chip--${props.variant}`,
    {
      'chip--selected': props.selected,
      'chip--disabled': props.disabled,
      'chip--selectable': props.selectable,
    },
  ]);

  function handleClick() {
    if (!props.selectable || props.disabled) return;
    emit('select', !props.selected);
  }

  function handleDismiss(event: Event) {
    event.stopPropagation();
    if (props.disabled) return;
    emit('dismiss');
  }
</script>

<template>
  <component
    :is="isButton ? 'button' : 'span'"
    :class="classes"
    :type="isButton ? 'button' : undefined"
    :disabled="isButton ? props.disabled || undefined : undefined"
    :aria-pressed="isButton ? props.selected : undefined"
    @click="handleClick"
  >
    <Icon v-if="icon" :name="icon" size="sm" class="chip__icon" aria-hidden="true" />
    <span class="chip__label">
      <slot />
    </span>
    <button
      v-if="dismissible"
      type="button"
      class="chip__dismiss"
      :disabled="props.disabled"
      aria-label="Dismiss"
      @click="handleDismiss"
    >
      <Icon name="X" size="sm" aria-hidden="true" />
    </button>
  </component>
</template>

<style scoped>
  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: var(--space-1) var(--space-3);
    border-radius: var(--radius-full);
    font-family: var(--font-family-sans);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    line-height: var(--line-height-tight);
    white-space: nowrap;
    cursor: default;
    border: none;
    transition:
      background-color var(--motion-duration-fast) var(--motion-ease-out),
      color var(--motion-duration-fast) var(--motion-ease-out),
      border-color var(--motion-duration-fast) var(--motion-ease-out),
      box-shadow var(--motion-duration-fast) var(--motion-ease-out);
  }

  /* ── variants ──────────────────────────────────────────────────────── */

  .chip--filled {
    background-color: var(--color-surface-muted);
    color: var(--color-text-primary);
  }

  .chip--outlined {
    background-color: transparent;
    color: var(--color-text-primary);
    box-shadow: inset 0 0 0 1px var(--color-border);
  }

  /* ── selected state ────────────────────────────────────────────────── */

  .chip--selected.chip--filled {
    background-color: var(--color-primary-100);
    color: var(--color-primary-700);
  }

  .chip--selected.chip--outlined {
    background-color: var(--color-primary-50);
    color: var(--color-primary-700);
    box-shadow: inset 0 0 0 1px var(--color-primary-500);
  }

  /* ── selectable (interactive) ──────────────────────────────────────── */

  .chip--selectable {
    cursor: pointer;
  }

  .chip--selectable:hover:not(.chip--disabled) {
    background-color: var(--color-neutral-200);
  }

  .chip--selectable.chip--selected:hover:not(.chip--disabled) {
    background-color: var(--color-primary-200);
  }

  .chip--selectable:focus-visible {
    outline: 2px solid var(--color-primary-500);
    outline-offset: 2px;
  }

  /* ── disabled ──────────────────────────────────────────────────────── */

  .chip--disabled {
    opacity: 0.5;
    cursor: not-allowed;
    pointer-events: none;
  }

  /* ── icon ──────────────────────────────────────────────────────────── */

  .chip__icon {
    flex: 0 0 auto;
  }

  /* ── label ─────────────────────────────────────────────────────────── */

  .chip__label {
    flex: 1 1 auto;
  }

  /* ── dismiss button ────────────────────────────────────────────────── */

  .chip__dismiss {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    margin-left: var(--space-1);
    border: none;
    background: none;
    color: inherit;
    cursor: pointer;
    border-radius: var(--radius-full);
    transition: background-color var(--motion-duration-fast) var(--motion-ease-out);
  }

  .chip__dismiss:hover {
    background-color: var(--color-neutral-300);
  }

  .chip__dismiss:focus-visible {
    outline: 2px solid var(--color-primary-500);
    outline-offset: 1px;
  }

  .chip__dismiss:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
</style>
