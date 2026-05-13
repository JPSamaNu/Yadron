<script setup lang="ts">
  /**
   * EmptyState.vue — standardized "no data" placeholder (design §6.7, req 31.1, 39.2).
   *
   * Every list screen MUST render an EmptyState when there is no data to
   * display. No silent empty tables — the user always sees a clear
   * message with an optional call-to-action.
   *
   * Anatomy:
   *   - Large muted icon (decorative, aria-hidden)
   *   - Bold title heading
   *   - Muted description (prop or slot)
   *   - Optional action slot (for a CTA button)
   *
   * Styling is anchored entirely on the alias token layer:
   *   - spacing uses the 4px-based scale (`--space-*`)
   *   - border-radius uses `--radius-md`
   *   - typography uses `--font-*` tokens
   *   - colors use `--color-text-*` semantic tokens
   *
   * Accessibility:
   *   - The icon is purely decorative (`aria-hidden="true"`)
   *   - The root element uses `role="status"` so screen readers
   *     announce the empty state politely
   *   - Title is rendered as a `<p>` with bold weight (not a heading)
   *     to avoid disrupting the page heading hierarchy
   */
  import { useSlots } from 'vue';

  import Icon from '../Icon/Icon.vue';
  import type { EmptyStateProps } from './types.js';

  const props = withDefaults(defineProps<EmptyStateProps>(), {
    icon: 'Inbox',
    description: undefined,
  });

  const slots = useSlots();
</script>

<template>
  <div class="empty-state" role="status">
    <Icon :name="props.icon" size="lg" class="empty-state-icon" />

    <p class="empty-state-title">{{ props.title }}</p>

    <p v-if="slots.description || props.description" class="empty-state-description">
      <slot name="description">{{ props.description }}</slot>
    </p>

    <div v-if="slots.action" class="empty-state-action">
      <slot name="action" />
    </div>
  </div>
</template>

<style scoped>
  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    padding: var(--space-8);
    text-align: center;
    font-family: var(--font-family-sans);
    line-height: var(--line-height-normal);
  }

  /* ── icon ───────────────────────────────────────────────────────────── */

  .empty-state-icon {
    color: var(--color-text-muted);
    opacity: 0.6;
  }

  /* ── title ──────────────────────────────────────────────────────────── */

  .empty-state-title {
    margin: 0;
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-semibold);
    color: var(--color-text-primary);
  }

  /* ── description ────────────────────────────────────────────────────── */

  .empty-state-description {
    margin: 0;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-regular);
    color: var(--color-text-muted);
    max-width: 36ch;
  }

  /* ── action ─────────────────────────────────────────────────────────── */

  .empty-state-action {
    margin-top: var(--space-2);
  }
</style>
