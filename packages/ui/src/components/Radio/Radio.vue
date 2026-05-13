<script setup lang="ts">
/**
 * Radio.vue — single radio button primitive (design §6.7, req 31.1, 26.2).
 *
 * Can be used standalone with explicit `name` + `v-model`, or as a child
 * of `RadioGroup` which provides name/modelValue/disabled via inject.
 *
 * A11y shape (req 26.2):
 *   - The native `<input type="radio">` owns focus, state, and keyboard
 *     semantics. It is visually hidden but NOT `display: none` so assistive
 *     tech and `:focus-visible` still work.
 *   - The whole thing is wrapped in a `<label>`, giving implicit for/id
 *     association even when no `id` is supplied.
 *   - Error state sets `aria-invalid="true"` and renders an error message
 *     with `role="alert"` linked via `aria-describedby`.
 *   - The visual circle is `aria-hidden` — it is painted chrome, not semantics.
 */
import { computed, inject, useId } from 'vue';
import type { RadioProps, RadioGroupContext } from './types.js';
import { RADIO_GROUP_KEY } from './keys.js';

const props = withDefaults(defineProps<RadioProps>(), {
  modelValue: undefined,
  name: undefined,
  label: undefined,
  disabled: false,
  error: false,
  id: undefined,
});

const emit = defineEmits<{
  (e: 'update:modelValue', next: string): void;
}>();

// Inherit context from RadioGroup if present.
const group = inject<RadioGroupContext | null>(RADIO_GROUP_KEY, null);

const resolvedName = computed(() => props.name ?? group?.name ?? undefined);
const resolvedModelValue = computed(() => props.modelValue ?? group?.modelValue);
const resolvedDisabled = computed(() => props.disabled || (group?.disabled ?? false));
const resolvedError = computed(() => {
  // Own error takes precedence; fall back to group error.
  if (props.error !== false) return props.error;
  return group?.error ?? false;
});

const isChecked = computed(() => resolvedModelValue.value === props.value);

// --- Error state ---
const hasError = computed(() => Boolean(resolvedError.value));
const errorMessage = computed(() =>
  typeof resolvedError.value === 'string' && resolvedError.value.length > 0
    ? resolvedError.value
    : undefined,
);

// Stable auto-id for aria-describedby wiring.
const autoId = useId();
const inputId = computed(() => props.id ?? autoId);
const errorId = computed(() => `${inputId.value}-error`);

const describedBy = computed(() =>
  errorMessage.value !== undefined ? errorId.value : undefined,
);

const ariaInvalid = computed<'true' | undefined>(() =>
  hasError.value ? 'true' : undefined,
);

function onChange(): void {
  if (resolvedDisabled.value) return;
  if (group) {
    group.select(props.value);
  }
  emit('update:modelValue', props.value);
}
</script>

<template>
  <label
    class="radio"
    :class="{ 'radio--disabled': resolvedDisabled, 'radio--error': hasError }"
  >
    <input
      class="radio-input"
      type="radio"
      :id="inputId"
      :name="resolvedName"
      :value="value"
      :checked="isChecked"
      :disabled="resolvedDisabled"
      :aria-invalid="ariaInvalid"
      :aria-describedby="describedBy"
      @change="onChange"
    />
    <span
      class="radio-circle"
      :class="{ 'radio-circle--checked': isChecked }"
      aria-hidden="true"
    >
      <span v-if="isChecked" class="radio-dot"></span>
    </span>
    <span v-if="label || $slots.default" class="radio-label">
      <slot>{{ label }}</slot>
    </span>
  </label>
  <span
    v-if="errorMessage !== undefined"
    :id="errorId"
    class="radio-error"
    role="alert"
  >
    {{ errorMessage }}
  </span>
</template>

<style scoped>
.radio {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--color-text-primary);
  cursor: pointer;
  user-select: none;
  position: relative;
}

.radio--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.radio--error .radio-circle {
  border-color: var(--color-feedback-error-fg);
}

.radio-input {
  position: absolute;
  inset: 0;
  opacity: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  cursor: inherit;
}

.radio-circle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-4);
  height: var(--space-4);
  background: var(--color-surface-base);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-full);
  transition:
    background-color var(--motion-duration-fast) var(--motion-ease-standard),
    border-color var(--motion-duration-fast) var(--motion-ease-standard);
  flex-shrink: 0;
}

.radio-circle--checked {
  border-color: var(--color-action-primary-bg);
}

.radio-dot {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--color-action-primary-bg);
}

.radio-input:focus-visible ~ .radio-circle {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.radio-label {
  line-height: var(--line-height-snug);
}

.radio-error {
  display: block;
  margin-top: var(--space-1);
  color: var(--color-feedback-error-fg);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
}
</style>
