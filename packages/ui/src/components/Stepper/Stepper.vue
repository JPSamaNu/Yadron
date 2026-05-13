<script setup lang="ts">
  /**
   * Stepper.vue — multi-step progression indicator (design §6.7, req 31.1, 21.4, 32.1).
   *
   * Used in:
   *   - Onboarding (5-step horizontal, non-interactive, design §6.10)
   *   - Label purchase confirmation overlay ("Reservando saldo" → "Guía generada")
   *
   * Non-interactive by design: the stepper is a progress indicator, not
   * a navigation control. Users cannot click to skip ahead (req 21.4).
   *
   * Accessibility:
   *   - Rendered as an ordered list (`<ol>`) for semantic step ordering.
   *   - The active step carries `aria-current="step"`.
   *   - Completed steps show a check icon (decorative, aria-hidden).
   *
   * Styling uses design tokens exclusively (--space-*, --color-*,
   * --radius-*, --font-*, --motion-*).
   */
  import { computed } from 'vue';

  import Icon from '../Icon/Icon.vue';
  import type { StepperProps, StepStatus } from './types.js';

  const props = withDefaults(defineProps<StepperProps>(), {
    currentStep: 0,
    orientation: 'horizontal',
  });

  /** Derive the effective status for each step. */
  const resolvedSteps = computed(() =>
    props.items.map((item, index) => {
      let status: StepStatus;
      if (item.status) {
        status = item.status;
      } else if (index < props.currentStep) {
        status = 'done';
      } else if (index === props.currentStep) {
        status = 'active';
      } else {
        status = 'pending';
      }
      return { ...item, status, index };
    }),
  );

  const containerClasses = computed(() => [
    'stepper',
    `stepper--${props.orientation}`,
  ]);
</script>

<template>
  <ol :class="containerClasses" role="list">
    <li
      v-for="(step, idx) in resolvedSteps"
      :key="idx"
      class="stepper-item"
      :class="`stepper-item--${step.status}`"
      :aria-current="step.status === 'active' ? 'step' : undefined"
    >
      <!-- Connector line (not rendered before the first step) -->
      <span
        v-if="idx > 0"
        class="stepper-connector"
        :class="{
          'stepper-connector--done': step.status === 'done' || step.status === 'active',
        }"
        aria-hidden="true"
      />

      <!-- Step indicator circle -->
      <span class="stepper-indicator" aria-hidden="true">
        <Icon v-if="step.status === 'done'" name="Check" size="sm" />
        <span v-else class="stepper-indicator-number">{{ idx + 1 }}</span>
      </span>

      <!-- Step text content -->
      <span class="stepper-content">
        <span class="stepper-label">{{ step.label }}</span>
        <span v-if="step.description" class="stepper-description">
          {{ step.description }}
        </span>
      </span>
    </li>
  </ol>
</template>

<style scoped>
  /* ── container ─────────────────────────────────────────────────────── */

  .stepper {
    display: flex;
    list-style: none;
    margin: 0;
    padding: 0;
    font-family: var(--font-family-sans);
  }

  .stepper--horizontal {
    flex-direction: row;
    align-items: flex-start;
  }

  .stepper--vertical {
    flex-direction: column;
  }

  /* ── step item ─────────────────────────────────────────────────────── */

  .stepper-item {
    display: flex;
    align-items: center;
    position: relative;
  }

  .stepper--horizontal .stepper-item {
    flex: 1;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  .stepper--vertical .stepper-item {
    flex-direction: row;
    align-items: flex-start;
    gap: var(--space-3);
    padding-bottom: var(--space-6);
  }

  .stepper--vertical .stepper-item:last-child {
    padding-bottom: 0;
  }

  /* ── connector line ────────────────────────────────────────────────── */

  .stepper-connector {
    background-color: var(--color-border-default);
    transition: background-color var(--motion-duration-fast) var(--motion-easing-default);
  }

  .stepper-connector--done {
    background-color: var(--color-primary-500);
  }

  .stepper--horizontal .stepper-connector {
    position: absolute;
    top: 0.875rem; /* center of the 1.75rem indicator */
    right: 50%;
    left: calc(-50% + 1.25rem);
    height: 0.125rem;
    transform: translateX(-0.25rem);
  }

  .stepper--horizontal .stepper-item:first-child .stepper-connector {
    display: none;
  }

  .stepper--vertical .stepper-connector {
    position: absolute;
    left: 0.8125rem; /* center of the 1.75rem indicator */
    top: calc(-100% + 1.75rem);
    bottom: 0;
    width: 0.125rem;
    height: calc(100% - 1.75rem);
  }

  /* ── indicator circle ──────────────────────────────────────────────── */

  .stepper-indicator {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.75rem;
    height: 1.75rem;
    border-radius: var(--radius-full);
    flex-shrink: 0;
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-semibold);
    line-height: 1;
    transition:
      background-color var(--motion-duration-fast) var(--motion-easing-default),
      border-color var(--motion-duration-fast) var(--motion-easing-default),
      color var(--motion-duration-fast) var(--motion-easing-default);
  }

  /* Pending state */
  .stepper-item--pending .stepper-indicator {
    background-color: var(--color-surface-muted);
    color: var(--color-text-muted);
    border: 0.125rem solid var(--color-border-default);
  }

  /* Active state — highlighted with primary color */
  .stepper-item--active .stepper-indicator {
    background-color: var(--color-primary-500);
    color: var(--color-neutral-0);
    border: 0.125rem solid var(--color-primary-500);
  }

  /* Done state — completed with primary background */
  .stepper-item--done .stepper-indicator {
    background-color: var(--color-primary-500);
    color: var(--color-neutral-0);
    border: 0.125rem solid var(--color-primary-500);
  }

  /* Error state */
  .stepper-item--error .stepper-indicator {
    background-color: var(--color-feedback-error-bg);
    color: var(--color-feedback-error-fg);
    border: 0.125rem solid var(--color-feedback-error-fg);
  }

  .stepper-indicator-number {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  /* ── text content ──────────────────────────────────────────────────── */

  .stepper-content {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .stepper--horizontal .stepper-content {
    margin-top: var(--space-2);
  }

  .stepper-label {
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    color: var(--color-text-primary);
    line-height: var(--line-height-tight);
  }

  .stepper-item--pending .stepper-label {
    color: var(--color-text-muted);
  }

  .stepper-item--active .stepper-label {
    color: var(--color-primary-700);
    font-weight: var(--font-weight-semibold);
  }

  .stepper-description {
    font-size: var(--font-size-xs);
    color: var(--color-text-muted);
    line-height: var(--line-height-normal);
  }
</style>
