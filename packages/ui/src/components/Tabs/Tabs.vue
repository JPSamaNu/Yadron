<script setup lang="ts">
/**
 * Tabs.vue — accessible tab navigation component (design §6.7, task 11.22).
 *
 * Built on Reka-UI's headless Tabs primitive for keyboard navigation
 * (ArrowLeft/ArrowRight move focus between triggers) and ARIA semantics
 * (role="tablist", role="tab", role="tabpanel", aria-selected).
 *
 * Two visual styles:
 *   - `underline` — page-level tabs with a bottom border indicator
 *   - `pill` — inline filter tabs with rounded background highlight
 *
 * Token usage:
 *   - `--color-action-primary-bg` for active indicator/pill background
 *   - `--color-text-primary`, `--color-text-muted` for trigger text
 *   - `--space-*` for padding and gaps
 *   - `--radius-full` for pill variant
 *   - `--font-size-sm`, `--font-family-sans` for typography
 *   - `--motion-duration-fast`, `--motion-ease-standard` for transitions
 *
 * A11y (req 26.6):
 *   - Reka-UI handles role="tablist", role="tab", role="tabpanel",
 *     aria-selected, and roving tabindex with ArrowLeft/ArrowRight.
 *   - Disabled tabs receive `data-disabled` and are skipped by keyboard nav.
 */

import { computed } from 'vue';
import {
  TabsContent,
  TabsList,
  TabsRoot,
  TabsTrigger,
} from 'reka-ui';
import type { TabItem, TabsVariant } from './types.js';

interface Props {
  /** The list of tab items to render. */
  items: TabItem[];
  /** Controlled active tab value (v-model). */
  modelValue?: string;
  /** Default active tab when uncontrolled. */
  defaultValue?: string;
  /** Visual style: `'underline'` for page tabs, `'pill'` for inline filters. */
  variant?: TabsVariant;
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: undefined,
  defaultValue: undefined,
  variant: 'underline',
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

const resolvedDefaultValue = computed(() => {
  if (props.defaultValue) return props.defaultValue;
  const firstEnabled = props.items.find((item) => !item.disabled);
  return firstEnabled?.value;
});

function onValueChange(value: string) {
  emit('update:modelValue', value);
}
</script>

<template>
  <TabsRoot
    :model-value="modelValue"
    :default-value="resolvedDefaultValue"
    class="tabs"
    :class="`tabs--${variant}`"
    @update:model-value="onValueChange"
  >
    <TabsList class="tabs__list" :class="`tabs__list--${variant}`">
      <TabsTrigger
        v-for="item in items"
        :key="item.value"
        :value="item.value"
        :disabled="item.disabled"
        class="tabs__trigger"
        :class="`tabs__trigger--${variant}`"
      >
        {{ item.label }}
        <span v-if="item.badge" class="tabs__badge">{{ item.badge }}</span>
      </TabsTrigger>
    </TabsList>

    <TabsContent
      v-for="item in items"
      :key="item.value"
      :value="item.value"
      class="tabs__content"
    >
      <slot :name="item.value" />
    </TabsContent>
  </TabsRoot>
</template>

<style scoped>
.tabs {
  display: flex;
  flex-direction: column;
  width: 100%;
}

/* ─── Tab list ─── */
.tabs__list {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.tabs__list--underline {
  border-bottom: 0.0625rem solid var(--color-border-subtle);
  gap: 0;
}

.tabs__list--pill {
  background: var(--color-surface-subtle);
  border-radius: var(--radius-full);
  padding: var(--space-1);
}

/* ─── Tab trigger (shared) ─── */
.tabs__trigger {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: 500;
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
  cursor: pointer;
  border: none;
  background: transparent;
  white-space: nowrap;
  transition:
    color var(--motion-duration-fast) var(--motion-ease-standard),
    background-color var(--motion-duration-fast) var(--motion-ease-standard),
    border-color var(--motion-duration-fast) var(--motion-ease-standard),
    box-shadow var(--motion-duration-fast) var(--motion-ease-standard);
}

.tabs__trigger:focus-visible {
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: 0.0625rem;
}

.tabs__trigger[data-disabled] {
  color: var(--color-text-muted);
  opacity: 0.5;
  cursor: not-allowed;
}

.tabs__trigger[data-state='active'] {
  color: var(--color-text-primary);
}

/* ─── Underline variant ─── */
.tabs__trigger--underline {
  padding: var(--space-2) var(--space-3);
  border-bottom: 0.125rem solid transparent;
  margin-bottom: -0.0625rem;
  border-radius: 0;
}

.tabs__trigger--underline[data-state='active'] {
  border-bottom-color: var(--color-action-primary-bg);
  color: var(--color-action-primary-bg);
}

/* ─── Pill variant ─── */
.tabs__trigger--pill {
  padding: var(--space-1) var(--space-3);
  border-radius: var(--radius-full);
}

.tabs__trigger--pill[data-state='active'] {
  background: var(--color-action-primary-bg);
  color: var(--color-action-primary-text);
}

/* ─── Badge ─── */
.tabs__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: var(--space-4);
  height: var(--space-4);
  padding: 0 var(--space-1);
  font-size: var(--font-size-xs);
  font-weight: 600;
  line-height: 1;
  border-radius: var(--radius-full);
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
}

.tabs__trigger[data-state='active'] .tabs__badge {
  background: var(--color-action-primary-bg);
  color: var(--color-action-primary-text);
}

.tabs__trigger--pill[data-state='active'] .tabs__badge {
  background: rgba(255, 255, 255, 0.2);
  color: var(--color-action-primary-text);
}

/* ─── Content panel ─── */
.tabs__content {
  padding-top: var(--space-3);
}
</style>
