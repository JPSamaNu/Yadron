<script setup lang="ts">
/**
 * Checkbox.vue — boolean input primitive (design §6.7, req 31.1, 26.2).
 *
 * Supports both controlled (`v-model`) and uncontrolled (`defaultChecked`)
 * usage so forms can opt into whichever ergonomics suit their wiring:
 *
 *   Controlled:
 *     <Checkbox v-model="agreed" label="He leído los términos" />
 *
 *   Uncontrolled:
 *     <Checkbox :default-checked="true" name="newsletter" value="yes" />
 *
 * A11y shape (req 26.2):
 *   - The native `<input type="checkbox">` owns focus, state, and keyboard
 *     semantics. It is visually hidden but NOT `display: none` so assistive
 *     tech and `:focus-visible` still work.
 *   - The whole thing is wrapped in a `<label>`, giving us implicit
 *     for/id association even when no `id` is supplied.
 *   - `aria-checked` is mirrored on the input ("mixed" when indeterminate)
 *     so screen readers announce the tri-state correctly.
 *   - The visual box is `aria-hidden` — it is painted chrome, not semantics.
 *   - Error state sets `aria-invalid="true"` and renders an error message
 *     with `role="alert"` linked via `aria-describedby`.
 *
 * Indeterminate is a DOM-only property (cannot be set via the `checked`
 * attribute) so we assign it through a template ref whenever the prop
 * flips.
 */
import { computed, ref, useId, useTemplateRef, watch } from 'vue';
import { Icon } from '../Icon/index.js';
import type { CheckboxProps } from './types.js';

const props = withDefaults(defineProps<CheckboxProps>(), {
  modelValue: undefined,
  defaultChecked: false,
  label: undefined,
  disabled: false,
  indeterminate: false,
  error: false,
  name: undefined,
  value: undefined,
  id: undefined,
});

const emit = defineEmits<{
  (e: 'update:modelValue', next: boolean): void;
}>();

/**
 * Internal state used ONLY when the component runs uncontrolled
 * (i.e. parent did not pass `modelValue`). Initialized from
 * `defaultChecked` and mutated locally on each user interaction.
 */
const internalChecked = ref(props.defaultChecked);
const isControlled = computed(() => props.modelValue !== undefined);
const checked = computed(() =>
  isControlled.value ? Boolean(props.modelValue) : internalChecked.value,
);

/**
 * Template ref on the native input so we can imperatively set the
 * `indeterminate` DOM property (no HTML attribute equivalent exists).
 */
const inputRef = useTemplateRef<HTMLInputElement>('inputEl');

/**
 * Keep the DOM `indeterminate` bit in sync whenever the prop flips or
 * the input mounts. Running `{ immediate: true, flush: 'post' }` covers
 * the initial render once the input has been attached.
 */
watch(
  [() => props.indeterminate, inputRef],
  ([isIndeterminate, el]) => {
    if (el) {
      el.indeterminate = Boolean(isIndeterminate);
    }
  },
  { immediate: true, flush: 'post' },
);

/**
 * `aria-checked` must report "mixed" while indeterminate, even if
 * `checked` resolves to true/false underneath — screen readers rely
 * on this to announce the tri-state correctly (WCAG 4.1.2).
 */
const ariaChecked = computed<'true' | 'false' | 'mixed'>(() => {
  if (props.indeterminate) return 'mixed';
  return checked.value ? 'true' : 'false';
});

const boxClasses = computed(() => ({
  'checkbox-box--checked': checked.value && !props.indeterminate,
  'checkbox-box--indeterminate': props.indeterminate,
}));

// --- Error state ---
const hasError = computed(() => Boolean(props.error));
const errorMessage = computed(() =>
  typeof props.error === 'string' && props.error.length > 0
    ? props.error
    : undefined,
);

// Stable auto-id for aria-describedby wiring.
const autoId = useId();
const inputId = computed(() => props.id ?? autoId);
const errorId = computed(() => `${inputId.value}-error`);

// Only advertise `aria-describedby` when there is a string message.
const describedBy = computed(() =>
  errorMessage.value !== undefined ? errorId.value : undefined,
);

const ariaInvalid = computed<'true' | undefined>(() =>
  hasError.value ? 'true' : undefined,
);

function onChange(event: Event): void {
  const target = event.target as HTMLInputElement;
  const next = target.checked;
  if (!isControlled.value) {
    internalChecked.value = next;
  }
  // Emit on every user change — controlled parents need it for v-model,
  // uncontrolled parents can still observe if they care.
  emit('update:modelValue', next);
}
</script>

<template>
  <label
    class="checkbox"
    :class="{ 'checkbox--disabled': disabled, 'checkbox--error': hasError }"
  >
    <input
      ref="inputEl"
      class="checkbox-input"
      type="checkbox"
      :id="inputId"
      :name="name"
      :value="value"
      :checked="checked"
      :disabled="disabled"
      :aria-checked="ariaChecked"
      :aria-invalid="ariaInvalid"
      :aria-describedby="describedBy"
      @change="onChange"
    />
    <span class="checkbox-box" :class="boxClasses" aria-hidden="true">
      <Icon v-if="indeterminate" name="Minus" size="sm" class="checkbox-glyph"></Icon>
      <Icon v-else-if="checked" name="Check" size="sm" class="checkbox-glyph"></Icon>
    </span>
    <span v-if="label || $slots.default" class="checkbox-label">
      <slot>{{ label }}</slot>
    </span>
  </label>
  <span
    v-if="errorMessage !== undefined"
    :id="errorId"
    class="checkbox-error"
    role="alert"
  >
    {{ errorMessage }}
  </span>
</template>

<style scoped>
.checkbox {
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

.checkbox--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.checkbox--error .checkbox-box {
  border-color: var(--color-feedback-error-fg);
}

.checkbox-input {
  position: absolute;
  inset: 0;
  opacity: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  cursor: inherit;
}

.checkbox-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-4);
  height: var(--space-4);
  background: var(--color-surface-base);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-sm);
  color: var(--color-action-primary-text);
  transition:
    background-color var(--motion-duration-fast) var(--motion-ease-standard),
    border-color var(--motion-duration-fast) var(--motion-ease-standard);
  flex-shrink: 0;
}

.checkbox-box--checked,
.checkbox-box--indeterminate {
  background: var(--color-action-primary-bg);
  border-color: var(--color-action-primary-bg);
}

.checkbox-glyph {
  color: var(--color-action-primary-text);
}

.checkbox-input:focus-visible ~ .checkbox-box {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.checkbox-label {
  line-height: var(--line-height-snug);
}

.checkbox-error {
  display: block;
  margin-top: var(--space-1);
  color: var(--color-feedback-error-fg);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
}
</style>
