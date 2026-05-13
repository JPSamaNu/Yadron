<script setup lang="ts">
/**
 * Select.vue — accessible single-value dropdown (design §6.7, task 11.9).
 *
 * Built on Reka-UI's headless Select primitive for keyboard navigation,
 * typeahead, and ARIA listbox semantics. Portal-rendered dropdown content
 * avoids overflow clipping from parent containers.
 *
 * Token usage:
 *   - Reuses `--input-*` tokens for the trigger shell (same visual
 *     language as Input.vue — they sit side-by-side in FormField).
 *   - Dropdown content uses `--color-surface-base`, `--shadow-md`,
 *     `--radius-lg` matching the design §6.4 elevation spec.
 *   - Focus/hover items use `--color-surface-subtle`.
 *
 * Sizing contract matches Button/Input (`sm|md|lg`) so components
 * align vertically in a FormField row.
 *
 * A11y (req 26.2, 26.7):
 *   - Reka-UI handles ARIA listbox, roving tabindex, and typeahead.
 *   - `aria-invalid="true"` set on the trigger when `error` is truthy.
 *   - Error message linked via `aria-describedby`.
 */

import { computed, useId } from 'vue';
import {
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from 'reka-ui';
import { Icon } from '../Icon/index.js';
import type { SelectOption, SelectSize } from './types.js';

interface Props {
  /** The list of selectable options. */
  options: SelectOption[];
  /** Controlled value (v-model). */
  modelValue?: string;
  /** Placeholder text shown when no value is selected. */
  placeholder?: string;
  /** Semantic size; defaults to `'md'`. */
  size?: SelectSize;
  /** Renders the select non-interactive and visually muted. */
  disabled?: boolean;
  /**
   * Error indicator. Truthy values set `aria-invalid="true"` on the
   * trigger. A non-empty string renders as a message below.
   */
  error?: string | boolean;
  /** Explicit id for the trigger element. */
  id?: string;
  /** Native `name` attribute (form submission). */
  name?: string;
  /**
   * Controlled open state. When provided, the dropdown open/close
   * is driven externally. Useful for programmatic control and testing.
   */
  open?: boolean;
  /** Initial open state when uncontrolled. Defaults to `false`. */
  defaultOpen?: boolean;
  /**
   * Whether to render the dropdown content in a portal (teleported to body).
   * Defaults to `true` for production use (avoids overflow clipping).
   * Set to `false` in test environments where Teleport doesn't work.
   */
  usePortal?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: undefined,
  placeholder: undefined,
  size: 'md',
  disabled: false,
  error: false,
  id: undefined,
  name: undefined,
  open: undefined,
  defaultOpen: false,
  usePortal: true,
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

const autoId = useId();
const triggerId = computed(() => props.id ?? autoId);
const errorId = computed(() => `${triggerId.value}-error`);

const hasError = computed(() => Boolean(props.error));
const errorMessage = computed(() =>
  typeof props.error === 'string' && props.error.length > 0
    ? props.error
    : undefined,
);

const describedBy = computed(() =>
  errorMessage.value !== undefined ? errorId.value : undefined,
);

const ariaInvalid = computed<'true' | undefined>(() =>
  hasError.value ? 'true' : undefined,
);

/** Resolve the label for the currently selected value from the options array. */
const selectedLabel = computed(() => {
  if (!props.modelValue) return undefined;
  const option = props.options.find((o) => o.value === props.modelValue);
  return option?.label;
});

function onValueChange(value: string) {
  emit('update:modelValue', value);
}
</script>

<template>
  <SelectRoot
    :model-value="modelValue"
    :disabled="disabled"
    :name="name"
    :open="open"
    :default-open="defaultOpen"
    @update:model-value="onValueChange"
  >
    <SelectTrigger
      :id="triggerId"
      class="select-trigger"
      :class="[
        `select-trigger--${size}`,
        {
          'select-trigger--error': hasError,
          'select-trigger--disabled': disabled,
        },
      ]"
      :aria-invalid="ariaInvalid"
      :aria-describedby="describedBy"
    >
      <SelectValue :placeholder="placeholder">
        <span v-if="selectedLabel">{{ selectedLabel }}</span>
      </SelectValue>
      <Icon name="ChevronDown" size="sm" class="select-trigger__icon" />
    </SelectTrigger>

    <SelectPortal v-if="usePortal">
      <SelectContent class="select-content" position="popper" :side-offset="4" force-mount>
        <SelectViewport class="select-viewport">
          <SelectItem
            v-for="option in options"
            :key="option.value"
            :value="option.value"
            :disabled="option.disabled"
            class="select-item"
          >
            <SelectItemIndicator class="select-item__indicator">
              <Icon name="Check" size="sm" />
            </SelectItemIndicator>
            <SelectItemText>{{ option.label }}</SelectItemText>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
    <SelectContent v-else class="select-content" position="popper" :side-offset="4" force-mount>
      <SelectViewport class="select-viewport">
        <SelectItem
          v-for="option in options"
          :key="option.value"
          :value="option.value"
          :disabled="option.disabled"
          class="select-item"
        >
          <SelectItemIndicator class="select-item__indicator">
            <Icon name="Check" size="sm" />
          </SelectItemIndicator>
          <SelectItemText>{{ option.label }}</SelectItemText>
        </SelectItem>
      </SelectViewport>
    </SelectContent>
  </SelectRoot>

  <span
    v-if="errorMessage !== undefined"
    :id="errorId"
    class="select-error"
    role="alert"
  >
    {{ errorMessage }}
  </span>
</template>

<style scoped>
.select-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  background: var(--input-bg);
  color: var(--input-text);
  border: 0.0625rem solid var(--input-border);
  border-radius: var(--input-radius);
  font-family: var(--font-family-sans);
  line-height: var(--line-height-snug);
  cursor: pointer;
  transition:
    border-color var(--motion-duration-fast) var(--motion-ease-standard),
    outline-color var(--motion-duration-fast) var(--motion-ease-standard);
}

.select-trigger:focus {
  border-color: var(--input-border-focus);
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: 0.0625rem;
}

.select-trigger--error {
  border-color: var(--color-feedback-error-fg);
}

.select-trigger--error:focus {
  border-color: var(--color-feedback-error-fg);
  outline-color: var(--color-feedback-error-fg);
}

.select-trigger--disabled {
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
  cursor: not-allowed;
}

/* Size-specific padding + type scale */
.select-trigger--sm {
  padding: var(--space-1) var(--space-2);
  font-size: var(--font-size-sm);
}

.select-trigger--md {
  padding: var(--space-2) var(--space-3);
  font-size: var(--font-size-md);
}

.select-trigger--lg {
  padding: var(--space-3) var(--space-4);
  font-size: var(--font-size-md);
}

.select-trigger__icon {
  flex-shrink: 0;
  color: var(--color-text-muted);
}

/* Dropdown content */
.select-content {
  background: var(--color-surface-base);
  border: 0.0625rem solid var(--color-border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  overflow: hidden;
  z-index: 50;
  min-width: var(--reka-select-trigger-width);
}

.select-viewport {
  padding: var(--space-1);
}

.select-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  line-height: var(--line-height-snug);
  color: var(--color-text-primary);
  border-radius: var(--radius-md);
  cursor: pointer;
  user-select: none;
  outline: none;
  transition: background-color var(--motion-duration-fast) var(--motion-ease-standard);
}

.select-item[data-highlighted] {
  background: var(--color-surface-subtle);
}

.select-item[data-disabled] {
  color: var(--color-text-muted);
  cursor: not-allowed;
}

.select-item__indicator {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-4);
  flex-shrink: 0;
  color: var(--color-action-primary-bg);
}

.select-error {
  display: block;
  margin-top: var(--space-1);
  color: var(--color-feedback-error-fg);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
}
</style>
