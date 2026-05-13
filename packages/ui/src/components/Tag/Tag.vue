<script setup lang="ts">
  /**
   * Tag.vue — non-interactive label/tag for categorization (design §6.7, requirement 31.1).
   *
   * Used across the platform for:
   *   - metadata labels on shipments, rate cards, and backoffice entities
   *   - categorization chips in filter results
   *   - removable filter tokens when `removable` is true
   *
   * Styling is anchored entirely on the alias token layer from
   * `packages/ui/src/tokens/index.css`:
   *
   *   - Uses `--radius-sm` (4px) for rounded corners — not a full pill.
   *   - Feedback variants (success / warning / error) use
   *     `--color-feedback-<variant>-bg|fg` tokens.
   *   - The `primary` variant uses `--color-primary-100` + `--color-primary-700`.
   *   - The `default` variant composes `surface.muted` + `text.primary`.
   *
   * When `removable` is true, a close button is rendered with an
   * accessible `aria-label` and emits the `remove` event on click.
   */
  import { computed } from 'vue';

  import type { TagProps, TagSize, TagVariant } from './types';

  const props = withDefaults(defineProps<TagProps>(), {
    variant: 'default',
    size: 'md',
    removable: false,
  });

  const emit = defineEmits<{
    remove: [];
  }>();

  const classes = computed(() => [
    'tag',
    `tag--${props.variant}`,
    `tag--size-${props.size}`,
  ]);

  function handleRemove() {
    emit('remove');
  }
</script>

<template>
  <span :class="classes">
    <span class="tag__content">
      <slot />
    </span>
    <button
      v-if="removable"
      type="button"
      class="tag__remove"
      aria-label="Remove"
      @click="handleRemove"
    >
      ×
    </button>
  </span>
</template>

<style scoped>
  .tag {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-family: var(--font-family-sans);
    font-weight: var(--font-weight-medium);
    line-height: var(--line-height-tight);
    white-space: nowrap;
    border-radius: var(--radius-sm);
  }

  /* ── sizes ─────────────────────────────────────────────────────────── */

  .tag--size-sm {
    padding: 0 var(--space-2);
    font-size: var(--font-size-xs);
  }

  .tag--size-md {
    padding: var(--space-1) var(--space-3);
    font-size: var(--font-size-sm);
  }

  /* ── variants ──────────────────────────────────────────────────────── */

  .tag--default {
    background-color: var(--color-surface-muted);
    color: var(--color-text-primary);
  }

  .tag--primary {
    background-color: var(--color-primary-100);
    color: var(--color-primary-700);
  }

  :global([data-theme='dark']) .tag--primary {
    background-color: var(--color-primary-900);
    color: var(--color-primary-200);
  }

  .tag--success {
    background-color: var(--color-feedback-success-bg);
    color: var(--color-feedback-success-fg);
  }

  .tag--warning {
    background-color: var(--color-feedback-warning-bg);
    color: var(--color-feedback-warning-fg);
  }

  .tag--error {
    background-color: var(--color-feedback-error-bg);
    color: var(--color-feedback-error-fg);
  }

  /* ── content ───────────────────────────────────────────────────────── */

  .tag__content {
    display: inline-flex;
    align-items: center;
  }

  /* ── remove button ─────────────────────────────────────────────────── */

  .tag__remove {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: none;
    background: none;
    color: currentColor;
    cursor: pointer;
    font-size: 1em;
    line-height: 1;
    opacity: 0.7;
    border-radius: var(--radius-sm);
    transition: opacity var(--motion-duration-fast) var(--motion-easing-default);
  }

  .tag__remove:hover {
    opacity: 1;
  }

  .tag__remove:focus-visible {
    outline: 2px solid var(--color-primary-500);
    outline-offset: 1px;
  }
</style>
