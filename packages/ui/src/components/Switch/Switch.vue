<script setup lang="ts">
/**
 * Switch.vue — accessible toggle switch (design §6.7, req 31.1, 26.2).
 *
 * A binary toggle for settings with immediate effect. Uses `role="switch"`
 * with `aria-checked` for screen reader semantics.
 *
 * Usage:
 *   <Switch v-model="darkMode" label="Modo oscuro" />
 *   <Switch v-model="notifications" size="sm" />
 *   <Switch v-model="active" disabled />
 *
 * A11y shape (req 26.2):
 *   - `<button role="switch" aria-checked="true|false">` is the semantic
 *     element — keyboard accessible via Space/Enter by default.
 *   - Label is associated via `aria-labelledby` when present.
 *   - Disabled state uses native `disabled` attribute.
 *   - Focus ring via `:focus-visible` outline.
 *
 * Motion:
 *   - Thumb slides using `transform: translateX()` with motion tokens.
 *   - `prefers-reduced-motion` disables the transition.
 */
import { computed, useId } from 'vue';
import type { SwitchProps } from './types.js';

const props = withDefaults(defineProps<SwitchProps>(), {
  modelValue: false,
  label: undefined,
  disabled: false,
  size: 'md',
  id: undefined,
});

const emit = defineEmits<{
  (e: 'update:modelValue', next: boolean): void;
}>();

const autoId = useId();
const switchId = computed(() => props.id ?? autoId);
const labelId = computed(() => `${switchId.value}-label`);

const isChecked = computed(() => Boolean(props.modelValue));

function toggle(): void {
  if (props.disabled) return;
  emit('update:modelValue', !isChecked.value);
}
</script>

<template>
  <div
    class="switch-wrapper"
    :class="[
      `switch-wrapper--${size}`,
      { 'switch-wrapper--disabled': disabled },
    ]"
  >
    <button
      :id="switchId"
      type="button"
      role="switch"
      class="switch-track"
      :class="[
        `switch-track--${size}`,
        { 'switch-track--checked': isChecked },
      ]"
      :aria-checked="String(isChecked)"
      :aria-labelledby="(label || $slots.default) ? labelId : undefined"
      :disabled="disabled"
      @click="toggle"
    >
      <span
        class="switch-thumb"
        :class="[
          `switch-thumb--${size}`,
          { 'switch-thumb--checked': isChecked },
        ]"
        aria-hidden="true"
      />
    </button>
    <span
      v-if="label || $slots.default"
      :id="labelId"
      class="switch-label"
      :class="`switch-label--${size}`"
      @click="toggle"
    >
      <slot>{{ label }}</slot>
    </span>
  </div>
</template>

<style scoped>
.switch-wrapper {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-family-sans);
  cursor: pointer;
  user-select: none;
}

.switch-wrapper--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Track */
.switch-track {
  position: relative;
  display: inline-flex;
  align-items: center;
  border: none;
  border-radius: var(--radius-full);
  background: var(--color-border-strong);
  cursor: inherit;
  padding: 0;
  flex-shrink: 0;
  transition:
    background-color var(--motion-duration-fast) var(--motion-ease-standard);
}

.switch-track--md {
  width: 36px;
  height: 20px;
}

.switch-track--sm {
  width: 28px;
  height: 16px;
}

.switch-track--checked {
  background: var(--color-action-primary-bg);
}

.switch-track:focus-visible {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

/* Thumb */
.switch-thumb {
  position: absolute;
  border-radius: var(--radius-full);
  background: var(--color-surface-base);
  box-shadow: var(--shadow-xs);
  transition:
    transform var(--motion-duration-base) var(--motion-ease-standard);
}

.switch-thumb--md {
  width: 16px;
  height: 16px;
  top: 2px;
  left: 2px;
}

.switch-thumb--md.switch-thumb--checked {
  transform: translateX(16px);
}

.switch-thumb--sm {
  width: 12px;
  height: 12px;
  top: 2px;
  left: 2px;
}

.switch-thumb--sm.switch-thumb--checked {
  transform: translateX(12px);
}

/* Label */
.switch-label {
  color: var(--color-text-primary);
  line-height: var(--line-height-snug);
  cursor: inherit;
}

.switch-label--md {
  font-size: var(--font-size-base);
}

.switch-label--sm {
  font-size: var(--font-size-sm);
}

/* Reduced motion */
@media (prefers-reduced-motion: reduce) {
  .switch-track,
  .switch-thumb {
    transition: none;
  }
}
</style>
