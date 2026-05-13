<script setup lang="ts">
/**
 * FormField.vue — form field wrapper (design §6.7, task 11.33).
 *
 * Pairs a `<label>` with any form input (Input, Select, Checkbox, etc.)
 * plus optional helper text and error message. All forms are built from
 * FormField — never naked inputs with sibling labels (design §6.7).
 *
 * Responsibilities:
 *   - Renders a `<label>` with `for` attribute pointing at the input id
 *   - Shows a required indicator (asterisk) when `required` is true
 *   - Displays helper text below the input (muted, `font-size-sm`)
 *   - Displays error message replacing helper text (`role="alert"`,
 *     `--color-feedback-error-fg`)
 *   - Generates a unique id via `useId()` and passes it to the default
 *     slot as a scoped slot prop so child inputs can bind it
 *   - Passes `describedBy` so child inputs can set `aria-describedby`
 *
 * Token usage:
 *   - `--space-1`, `--space-2` for vertical gaps
 *   - `--font-size-sm`, `--font-size-base` for type scale
 *   - `--color-text-muted` for helper text
 *   - `--color-feedback-error-fg` for error message
 *   - `--font-family-sans` for consistent type
 *   - `--line-height-snug` for compact form layout
 */

import { computed, useId } from 'vue';
import type { FormFieldProps, FormFieldSlotProps } from './types.js';

const props = withDefaults(defineProps<FormFieldProps>(), {
  required: false,
  helperText: undefined,
  error: undefined,
  id: undefined,
});

// Generate a stable unique id for label-input association.
const autoId = useId();
const fieldId = computed(() => props.id ?? autoId);

// Description element id (for aria-describedby on the child input).
const descriptionId = computed(() => `${fieldId.value}-description`);

// Whether we have an error message to display.
const hasError = computed(
  () => typeof props.error === 'string' && props.error.length > 0,
);

// Whether we have helper text to display (only when no error).
const hasHelper = computed(
  () =>
    !hasError.value &&
    typeof props.helperText === 'string' &&
    props.helperText.length > 0,
);

// Whether there is any description element rendered (for aria-describedby).
const hasDescription = computed(() => hasError.value || hasHelper.value);

// Scoped slot props passed to the default slot.
const slotProps = computed<FormFieldSlotProps>(() => ({
  id: fieldId.value,
  describedBy: hasDescription.value ? descriptionId.value : undefined,
  hasError: hasError.value,
}));
</script>

<template>
  <div class="form-field">
    <label :for="fieldId" class="form-field__label">
      {{ label }}
      <span v-if="required" class="form-field__required" aria-hidden="true">*</span>
    </label>

    <div class="form-field__control">
      <slot v-bind="slotProps" />
    </div>

    <span
      v-if="hasError"
      :id="descriptionId"
      class="form-field__error"
      role="alert"
    >
      {{ error }}
    </span>

    <span
      v-else-if="hasHelper"
      :id="descriptionId"
      class="form-field__helper"
    >
      {{ helperText }}
    </span>
  </div>
</template>

<style scoped>
.form-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  font-family: var(--font-family-sans);
}

.form-field__label {
  display: inline-flex;
  align-items: baseline;
  gap: var(--space-1);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  line-height: var(--line-height-snug);
  color: var(--color-text);
  cursor: pointer;
}

.form-field__required {
  color: var(--color-feedback-error-fg);
  font-weight: var(--font-weight-semibold);
}

.form-field__control {
  display: flex;
  flex-direction: column;
}

.form-field__helper {
  display: block;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
  color: var(--color-text-muted);
}

.form-field__error {
  display: block;
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
  color: var(--color-feedback-error-fg);
}
</style>
