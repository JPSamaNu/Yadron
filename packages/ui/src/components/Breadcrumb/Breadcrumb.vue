<script setup lang="ts">
  /**
   * Breadcrumb.vue — navigation breadcrumb trail (design §6.7).
   *
   * Used across the platform for:
   *   - account hierarchy location ("MiCuenta > SubCuenta A > SubCuenta B")
   *   - backoffice navigation context
   *   - multi-level page hierarchies
   *
   * Accessibility:
   *   - Wrapped in a `<nav>` with `aria-label="Breadcrumb"`
   *   - Uses an `<ol>` for ordered list semantics
   *   - Current/last item rendered as `<span>` with `aria-current="page"`
   *   - Separators are `aria-hidden` so screen readers skip them
   *
   * Styling uses design tokens exclusively (--space-*, --color-*,
   * --font-*). No raw pixel values outside the token scale.
   */
  import { computed } from 'vue';

  import Icon from '../Icon/Icon.vue';
  import type { BreadcrumbProps } from './types.js';

  const props = withDefaults(defineProps<BreadcrumbProps>(), {
    separator: 'ChevronRight',
  });

  /**
   * Determine if an item is the current page.
   * If any item has an explicit `current: true`, only that item is current.
   * Otherwise, the last item is treated as current by default.
   */
  const resolvedItems = computed(() => {
    const hasExplicitCurrent = props.items.some((item) => item.current === true);
    return props.items.map((item, index) => ({
      ...item,
      isCurrent: hasExplicitCurrent
        ? item.current === true
        : index === props.items.length - 1,
    }));
  });
</script>

<template>
  <nav aria-label="Breadcrumb" class="breadcrumb">
    <ol class="breadcrumb-list">
      <li
        v-for="(item, index) in resolvedItems"
        :key="index"
        class="breadcrumb-item"
      >
        <span
          v-if="item.isCurrent"
          class="breadcrumb-current"
          aria-current="page"
        >
          {{ item.label }}
        </span>
        <a
          v-else
          :href="item.href"
          class="breadcrumb-link"
        >
          {{ item.label }}
        </a>
        <span
          v-if="index < resolvedItems.length - 1"
          aria-hidden="true"
          class="breadcrumb-separator"
        >
          <Icon :name="separator" size="sm" />
        </span>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
  .breadcrumb {
    font-family: var(--font-family-sans);
    font-size: var(--font-size-sm);
    line-height: var(--line-height-snug);
  }

  .breadcrumb-list {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-1);
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .breadcrumb-item {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }

  .breadcrumb-link {
    color: var(--color-text-muted);
    text-decoration: none;
    border-radius: var(--radius-sm);
    padding: var(--space-1);
    transition: color var(--motion-duration-fast) var(--motion-ease-out);
  }

  .breadcrumb-link:hover {
    color: var(--color-primary-500);
    text-decoration: underline;
  }

  .breadcrumb-link:focus-visible {
    outline: 2px solid var(--color-primary-500);
    outline-offset: 2px;
  }

  .breadcrumb-separator {
    display: inline-flex;
    align-items: center;
    color: var(--color-text-muted);
  }

  .breadcrumb-current {
    color: var(--color-text-primary);
    font-weight: var(--font-weight-medium);
    padding: var(--space-1);
  }
</style>
