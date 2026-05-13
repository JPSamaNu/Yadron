<script setup lang="ts">
/**
 * RadioGroup.vue — group wrapper that manages shared name and v-model
 * for child Radio components (design §6.7, req 31.1).
 *
 * Renders a `<fieldset>` with an optional `<legend>` for accessibility.
 * Provides context to child Radio components via Vue's provide/inject
 * so they inherit name, modelValue, disabled, and error state without
 * explicit prop drilling.
 *
 * A11y shape:
 *   - `<fieldset>` groups the radios semantically.
 *   - `<legend>` labels the group for screen readers.
 *   - `role="radiogroup"` is implicit via fieldset containing radios.
 */
import { computed, provide } from 'vue';
import type { RadioGroupProps, RadioGroupContext } from './types.js';
import { RADIO_GROUP_KEY } from './keys.js';

const props = withDefaults(defineProps<RadioGroupProps>(), {
  modelValue: undefined,
  disabled: false,
  error: false,
  legend: undefined,
});

const emit = defineEmits<{
  (e: 'update:modelValue', next: string): void;
}>();

const hasError = computed(() => Boolean(props.error));
const errorMessage = computed(() =>
  typeof props.error === 'string' && props.error.length > 0
    ? props.error
    : undefined,
);

function select(value: string): void {
  emit('update:modelValue', value);
}

provide<RadioGroupContext>(RADIO_GROUP_KEY, {
  name: props.name,
  get modelValue() {
    return props.modelValue;
  },
  get disabled() {
    return props.disabled;
  },
  get error() {
    return props.error;
  },
  select,
});
</script>

<template>
  <fieldset
    class="radio-group"
    :class="{ 'radio-group--disabled': disabled, 'radio-group--error': hasError }"
    role="radiogroup"
    :aria-invalid="hasError ? 'true' : undefined"
  >
    <legend v-if="legend" class="radio-group-legend">{{ legend }}</legend>
    <div class="radio-group-items">
      <slot></slot>
    </div>
    <span
      v-if="errorMessage !== undefined"
      class="radio-group-error"
      role="alert"
    >
      {{ errorMessage }}
    </span>
  </fieldset>
</template>

<style scoped>
.radio-group {
  border: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.radio-group--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.radio-group-legend {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--color-text-primary);
  margin-bottom: var(--space-2);
  padding: 0;
}

.radio-group-items {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.radio-group-error {
  display: block;
  margin-top: var(--space-1);
  color: var(--color-feedback-error-fg);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
}
</style>
