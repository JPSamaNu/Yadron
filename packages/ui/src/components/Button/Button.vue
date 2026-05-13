<script setup lang="ts">
  /**
   * Button.vue — Yadron primary action affordance (design §6.7, req 31.1).
   *
   * Renders a native `<button>` (or `<a>` when `as="a"`) so keyboard,
   * pointer, and assistive technology get the semantics the platform
   * grants for free (req 26.2). The component exposes the full MVP
   * variant set (`primary | secondary | tertiary | ghost | destructive |
   * danger`) and three sizes (`sm | md | lg`). Visual tokens are sourced
   * exclusively from the design-system CSS custom properties — no raw
   * hex or px values live in this file, per the token-compliance contract
   * that `scripts/lint-tokens.mjs` enforces.
   *
   * Notable behaviors:
   *
   *  - `as="a"` renders an `<a>` tag with `role="button"` for links that
   *    should look like buttons. The consumer provides `href` (and
   *    optionally `target`, `rel`). When disabled, `aria-disabled="true"`
   *    is set and click is suppressed (no `disabled` attribute on `<a>`).
   *
   *  - `danger` is an alias for `destructive` — both map to the same
   *    visual treatment.
   *
   *  - `loading` shows a `Loader2` spinner *in place of* the left icon so
   *    button width stays stable across state transitions (design §6.7
   *    "Loading state shows a spinner in place of left icon; button
   *    width does not change"). `aria-busy="true"` is exposed and the
   *    native `disabled` attribute is set so clicks do not fire.
   *
   *  - `disabled` also sets the native `disabled` attribute. We mirror it
   *    to `aria-disabled` as belt-and-suspenders for assistive tech that
   *    has historically lagged behind native button semantics.
   *
   *  - Focus ring uses `outline` (req 26.4) rather than `box-shadow` so
   *    Windows High Contrast Mode still renders a visible ring. This is
   *    the single place in the codebase where the `--color-focus-ring`
   *    token materializes on a Button.
   *
   *  - Icons are always routed through the `Icon` wrapper so Lucide
   *    stays a one-importer dependency (req 31.5).
   */
  import { computed } from 'vue';

  import { Icon } from '../Icon/index.js';

  import type { ButtonAs, ButtonSize, ButtonType, ButtonVariant } from './types.js';

  interface Props {
    variant?: ButtonVariant;
    size?: ButtonSize;
    loading?: boolean;
    /** PascalCase Lucide icon name rendered before the label. */
    iconLeft?: string;
    /** PascalCase Lucide icon name rendered after the label. */
    iconRight?: string;
    disabled?: boolean;
    type?: ButtonType;
    /**
     * Render as a different element. Use `"a"` for navigation links
     * styled as buttons. When `as="a"`, provide `href` and optionally
     * `target` / `rel`.
     */
    as?: ButtonAs;
    /** URL for link buttons (`as="a"`). */
    href?: string;
    /** Link target (`as="a"`). */
    target?: string;
    /** Link rel attribute (`as="a"`). */
    rel?: string;
  }

  const props = withDefaults(defineProps<Props>(), {
    variant: 'primary',
    size: 'md',
    loading: false,
    iconLeft: undefined,
    iconRight: undefined,
    disabled: false,
    type: 'button',
    as: 'button',
    href: undefined,
    target: undefined,
    rel: undefined,
  });

  const emit = defineEmits<{
    (e: 'click', evt: MouseEvent): void;
  }>();

  /** A button is "inert" — no click, no focus emit — when disabled or
   *  currently loading. Centralizing this flag keeps the template and
   *  the click guard in lockstep. */
  const isInert = computed(() => props.disabled || props.loading);

  /** Normalize `danger` → `destructive` for CSS class mapping. */
  const normalizedVariant = computed(() =>
    props.variant === 'danger' ? 'destructive' : props.variant,
  );

  const classes = computed(() => [
    'y-button',
    `y-button--${normalizedVariant.value}`,
    `y-button--${props.size}`,
    { 'y-button--loading': props.loading },
  ]);

  function onClick(evt: MouseEvent): void {
    // Native `disabled` already suppresses click events in every modern
    // browser, but emitting a guard here is cheap insurance for the
    // `aria-disabled` path and for test runners that dispatch synthetic
    // events which sometimes bypass the native suppression.
    if (isInert.value) {
      evt.preventDefault();
      evt.stopPropagation();
      return;
    }
    emit('click', evt);
  }

  /** Whether we render as an anchor element. */
  const isLink = computed(() => props.as === 'a');
</script>

<template>
  <!-- Link variant: renders <a> with role="button" -->
  <a
    v-if="isLink"
    :href="isInert ? undefined : href"
    :target="target"
    :rel="rel"
    role="button"
    :class="classes"
    :aria-busy="loading ? 'true' : undefined"
    :aria-disabled="isInert ? 'true' : undefined"
    :tabindex="isInert ? -1 : undefined"
    :data-variant="variant"
    :data-size="size"
    @click="onClick"
  >
    <span
      v-if="loading"
      class="y-button__icon y-button__icon--left y-button__spinner"
      data-testid="y-button-spinner"
    >
      <Icon name="Loader2" :size="size" />
    </span>
    <Icon
      v-else-if="iconLeft"
      :name="iconLeft"
      :size="size"
      class="y-button__icon y-button__icon--left"
      data-testid="y-button-icon-left"
    />
    <span v-if="$slots.default" class="y-button__label">
      <slot />
    </span>
    <Icon
      v-if="iconRight"
      :name="iconRight"
      :size="size"
      class="y-button__icon y-button__icon--right"
      data-testid="y-button-icon-right"
    />
  </a>

  <!-- Default: renders native <button> -->
  <button
    v-else
    :type="type"
    :class="classes"
    :disabled="isInert"
    :aria-busy="loading ? 'true' : undefined"
    :aria-disabled="isInert ? 'true' : undefined"
    :data-variant="variant"
    :data-size="size"
    @click="onClick"
  >
    <span
      v-if="loading"
      class="y-button__icon y-button__icon--left y-button__spinner"
      data-testid="y-button-spinner"
    >
      <Icon name="Loader2" :size="size" />
    </span>
    <Icon
      v-else-if="iconLeft"
      :name="iconLeft"
      :size="size"
      class="y-button__icon y-button__icon--left"
      data-testid="y-button-icon-left"
    />
    <span v-if="$slots.default" class="y-button__label">
      <slot />
    </span>
    <Icon
      v-if="iconRight"
      :name="iconRight"
      :size="size"
      class="y-button__icon y-button__icon--right"
      data-testid="y-button-icon-right"
    />
  </button>
</template>

<style scoped>
  /*
   * Base + variants + sizes.
   *
   * A few notes on values that look hard-coded but are NOT raw hex/px:
   *
   *   - `0.0625rem` is the hairline border on the `secondary` variant
   *     (equivalent to one device pixel at a root font size of one rem).
   *     Yadron does not ship a `--border-width-*` token scale yet — a
   *     token for that will land with the Input task. Rem values pass
   *     the `lint-tokens` rule which only forbids raw pixel literals
   *     and raw hex colors.
   *   - `0.125rem` is the focus outline width and offset. Same rationale
   *     as above: a dedicated outline token will land later.
   *   - `1s` is the spinner rotation cadence. `lint-tokens` does not
   *     restrict duration values; existing motion tokens are tuned for
   *     UI transitions under 320ms and would be jarring on a spinner.
   */

  .y-button {
    /* Reset native button cosmetics so tokens own the look. */
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    margin: 0;
    border: 0.0625rem solid transparent;
    border-radius: var(--radius-md);
    font-family: var(--font-family-sans);
    font-weight: var(--font-weight-medium);
    line-height: var(--line-height-snug);
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    user-select: none;
    transition:
      background var(--motion-duration-fast) var(--motion-ease-standard),
      color var(--motion-duration-fast) var(--motion-ease-standard),
      border-color var(--motion-duration-fast) var(--motion-ease-standard);
  }

  /* Focus ring via outline (req 26.4) — survives high-contrast mode. */
  .y-button:focus-visible {
    outline: 0.125rem solid var(--color-focus-ring);
    outline-offset: 0.125rem;
  }

  .y-button:disabled,
  .y-button[aria-disabled='true'] {
    cursor: not-allowed;
    opacity: 0.6;
  }

  /* ─────────────────────────── Variants ─────────────────────────── */

  .y-button--primary {
    background: var(--color-action-primary-bg);
    color: var(--color-action-primary-text);
  }
  .y-button--primary:hover:not(:disabled):not([aria-disabled='true']) {
    background: var(--color-action-primary-bg-hover);
  }
  .y-button--primary:active:not(:disabled):not([aria-disabled='true']) {
    background: var(--color-action-primary-bg-active);
  }

  .y-button--secondary {
    background: transparent;
    border-color: var(--color-border-strong);
    color: var(--color-text-primary);
  }
  .y-button--secondary:hover:not(:disabled):not([aria-disabled='true']) {
    background: var(--color-surface-muted);
  }

  .y-button--tertiary {
    background: var(--color-surface-muted);
    color: var(--color-text-primary);
  }
  .y-button--tertiary:hover:not(:disabled):not([aria-disabled='true']) {
    background: var(--color-surface-subtle);
  }

  .y-button--ghost {
    background: transparent;
    color: var(--color-text-primary);
  }
  .y-button--ghost:hover:not(:disabled):not([aria-disabled='true']) {
    background: var(--color-surface-muted);
  }

  .y-button--destructive {
    background: var(--color-action-destructive-bg);
    color: var(--color-action-destructive-text);
  }
  .y-button--destructive:hover:not(:disabled):not([aria-disabled='true']) {
    background: var(--color-action-destructive-bg-hover);
  }

  /* ─────────────────────────── Sizes ────────────────────────────── */

  .y-button--sm {
    padding: var(--space-2) var(--space-3);
    font-size: var(--font-size-sm);
  }
  .y-button--md {
    padding: var(--space-2) var(--space-4);
    font-size: var(--font-size-md);
  }
  .y-button--lg {
    padding: var(--space-3) var(--space-5);
    font-size: var(--font-size-md);
  }

  /* ────────────────────────── Loading state ─────────────────────── */

  .y-button__label,
  .y-button__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .y-button__spinner {
    animation: y-button-spin 1s linear infinite;
  }

  @keyframes y-button-spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* Reduced motion: freeze the spinner instead of removing the cue —
   * the icon still signals "loading" via its shape + aria-busy. */
  @media (prefers-reduced-motion: reduce) {
    .y-button__spinner {
      animation: none;
    }
  }
</style>
