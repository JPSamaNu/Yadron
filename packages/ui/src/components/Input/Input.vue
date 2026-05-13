<script setup lang="ts">
  /**
   * Input.vue — text entry primitive (design §6.7, task 11.8).
   *
   * A native `<input>` wrapped in a shell that hosts an optional
   * prefix/suffix adornment. Everything is driven by tokens so light
   * and dark themes stay in lockstep (design §6.2, §6.8):
   *   - `--input-bg`, `--input-text`, `--input-border`,
   *     `--input-border-focus`, `--input-placeholder`, `--input-radius`
   *   - feedback: `--color-feedback-error-fg`
   *   - focus ring: `outline` on `:focus-within` (never `box-shadow`),
   *     matching the WCAG high-contrast guarantee in requirement 26.4.
   *
   * API choices:
   *   - Two separate props for adornments — `prefix` / `suffix` for plain
   *     text, `prefixIcon` / `suffixIcon` for Lucide names routed through
   *     `Icon.vue`. Keeping icon vs text explicit is clearer than sniffing
   *     the string shape and lets TypeScript catch typos on icon names
   *     the same way the rest of the app does.
   *   - `error` is `string | boolean`. Truthy → `aria-invalid="true"` and,
   *     if the value is a non-empty string, a sibling `<span role="alert">`
   *     rendered below the input. The error span carries a stable `id`
   *     referenced from `aria-describedby` so screen readers announce the
   *     message alongside the field (requirement 26.7).
   *   - `modelValue` is wired via Vue 3.5 `defineModel<string | number>()`.
   *     The input always exposes a `string` to the DOM; when the consumer
   *     passes a number we still forward the raw string back on `input`,
   *     which is the standard HTML form-field behavior and avoids
   *     parse/format surprises inside a primitive.
   *
   * Sizing contract matches the Button/Icon scale (`sm|md|lg`) so the
   * components align vertically in a FormField row without per-call
   * spacing hacks.
   */

  import { computed, useId } from 'vue';

  import { Icon } from '../Icon/index.js';
  import type { InputProps, InputSize, InputType } from './types.js';

  interface Props extends InputProps {}

  const props = withDefaults(defineProps<Props>(), {
    type: 'text',
    placeholder: undefined,
    error: false,
    prefix: undefined,
    prefixIcon: undefined,
    suffix: undefined,
    suffixIcon: undefined,
    size: 'md',
    disabled: false,
    id: undefined,
    name: undefined,
    autocomplete: undefined,
  });

  const model = defineModel<string | number | undefined>();

  // A stable auto-id keeps `aria-describedby` wiring honest even when the
  // consumer doesn't pass an `id`. `useId()` is SSR-safe in Vue 3.5.
  const autoId = useId();
  const inputId = computed(() => props.id ?? autoId);
  const errorId = computed(() => `${inputId.value}-error`);

  const hasError = computed(() => Boolean(props.error));
  const errorMessage = computed(() =>
    typeof props.error === 'string' && props.error.length > 0
      ? props.error
      : undefined,
  );

  // Only advertise `aria-describedby` when there is a string message to
  // describe. Pointing at an empty node would mislead screen readers.
  const describedBy = computed(() =>
    errorMessage.value !== undefined ? errorId.value : undefined,
  );

  // Bind `aria-invalid` as a string so the attribute always serializes
  // exactly as `"true"` or is omitted entirely (we set `undefined` when
  // valid). Vue drops attributes with `undefined`/`null` values, which
  // is exactly the contract the spec asserts.
  const ariaInvalid = computed<'true' | undefined>(() =>
    hasError.value ? 'true' : undefined,
  );

  function onInput(event: Event) {
    const target = event.target as HTMLInputElement;
    model.value = target.value;
  }
</script>

<template>
  <span
    class="input-shell"
    :class="[`input-shell--${size}`, { 'input-shell--error': hasError, 'input-shell--disabled': disabled }]"
  >
    <span v-if="prefixIcon" class="input-shell__adornment" aria-hidden="true">
      <Icon :name="prefixIcon" :size="size === 'lg' ? 'md' : 'sm'" />
    </span>
    <span v-else-if="prefix" class="input-shell__adornment" aria-hidden="true">
      {{ prefix }}
    </span>

    <input
      :id="inputId"
      class="input-shell__input"
      :type="type"
      :value="model ?? ''"
      :placeholder="placeholder"
      :disabled="disabled"
      :name="name"
      :autocomplete="autocomplete"
      :aria-invalid="ariaInvalid"
      :aria-describedby="describedBy"
      @input="onInput"
    />

    <span v-if="suffixIcon" class="input-shell__adornment" aria-hidden="true">
      <Icon :name="suffixIcon" :size="size === 'lg' ? 'md' : 'sm'" />
    </span>
    <span v-else-if="suffix" class="input-shell__adornment" aria-hidden="true">
      {{ suffix }}
    </span>
  </span>

  <span
    v-if="errorMessage !== undefined"
    :id="errorId"
    class="input-error"
    role="alert"
  >
    {{ errorMessage }}
  </span>
</template>

<style scoped>
  .input-shell {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    background: var(--input-bg);
    color: var(--input-text);
    /*
     * Hairline border expressed in rem so it scales with root font-size
     * and does not trip the raw-pixel token linter — same approach
     * Badge uses for its dot indicator.
     */
    border: 0.0625rem solid var(--input-border);
    border-radius: var(--input-radius);
    font-family: var(--font-family-sans);
    line-height: var(--line-height-snug);
    transition:
      border-color var(--motion-duration-fast) var(--motion-ease-standard),
      outline-color var(--motion-duration-fast) var(--motion-ease-standard);
  }

  .input-shell:focus-within {
    border-color: var(--input-border-focus);
    /*
     * Focus ring weight + offset mirror the Button/Checkbox contract
     * while honoring the no-raw-pixel rule. Required by requirement
     * 26.4 (visible focus via outline, never box-shadow-only).
     */
    outline: 0.125rem solid var(--color-focus-ring);
    outline-offset: 0.0625rem;
  }

  .input-shell--error {
    border-color: var(--color-feedback-error-fg);
  }

  .input-shell--error:focus-within {
    border-color: var(--color-feedback-error-fg);
    outline-color: var(--color-feedback-error-fg);
  }

  .input-shell--disabled {
    background: var(--color-surface-muted);
    color: var(--color-text-muted);
    cursor: not-allowed;
  }

  /* Size-specific padding + type scale. Matches the Button/Icon
   * three-step scale so primitives line up in a FormField row. */
  .input-shell--sm {
    padding: var(--space-1) var(--space-2);
    font-size: var(--font-size-sm);
  }

  .input-shell--md {
    padding: var(--space-2) var(--space-3);
    font-size: var(--font-size-md);
  }

  .input-shell--lg {
    padding: var(--space-3) var(--space-4);
    font-size: var(--font-size-md);
  }

  .input-shell__adornment {
    display: inline-flex;
    align-items: center;
    color: var(--color-text-muted);
    flex-shrink: 0;
  }

  .input-shell__input {
    flex: 1 1 auto;
    min-width: 0;
    background: transparent;
    color: inherit;
    border: none;
    outline: none;
    padding: 0;
    margin: 0;
    font: inherit;
    letter-spacing: inherit;
  }

  .input-shell__input::placeholder {
    color: var(--input-placeholder);
    opacity: 1;
  }

  .input-shell__input:disabled {
    color: var(--color-text-muted);
    cursor: not-allowed;
  }

  .input-error {
    display: block;
    margin-top: var(--space-1);
    color: var(--color-feedback-error-fg);
    font-family: var(--font-family-sans);
    font-size: var(--font-size-sm);
    line-height: var(--line-height-snug);
  }
</style>
