<script setup lang="ts">
/**
 * DatePicker.vue — accessible date input with calendar dropdown (design §6.7, task 11.34).
 *
 * Built on Reka-UI's headless DatePicker primitive for keyboard navigation,
 * month/year nav, and ARIA calendar grid semantics. v-model as ISO string
 * (YYYY-MM-DD).
 *
 * Token usage:
 *   - Trigger reuses `--input-*` tokens (same visual language as Input.vue).
 *   - Calendar content uses `--color-surface-base`, `--shadow-md`, `--radius-lg`.
 *   - Day cells use `--color-surface-subtle` on hover, `--color-action-primary-bg`
 *     when selected.
 *
 * A11y (req 26.2, 26.6):
 *   - Reka-UI handles ARIA grid, roving tabindex, and keyboard navigation.
 *   - `aria-invalid="true"` set on the trigger when `error` is truthy.
 *   - Error message linked via `aria-describedby`.
 *   - Keyboard-only user can pick a date via arrow keys + Enter.
 */

import { computed, useId, watch } from 'vue';
import {
  DatePickerCalendar,
  DatePickerCell,
  DatePickerCellTrigger,
  DatePickerContent,
  DatePickerField,
  DatePickerGrid,
  DatePickerGridBody,
  DatePickerGridHead,
  DatePickerGridRow,
  DatePickerHeadCell,
  DatePickerHeader,
  DatePickerHeading,
  DatePickerInput,
  DatePickerNext,
  DatePickerPrev,
  DatePickerRoot,
  DatePickerTrigger,
} from 'reka-ui';
import { CalendarDate, type DateValue } from '@internationalized/date';
import { Icon } from '../Icon/index.js';
import type { DatePickerSize } from './types.js';

interface Props {
  /** The selected date value (v-model) as ISO string YYYY-MM-DD. */
  modelValue?: string | null;
  /** Placeholder text shown when no date is selected. */
  placeholder?: string;
  /** Minimum selectable date as ISO string YYYY-MM-DD. */
  minDate?: string;
  /** Maximum selectable date as ISO string YYYY-MM-DD. */
  maxDate?: string;
  /** Error indicator. Truthy → aria-invalid. String renders as message. */
  error?: string | boolean;
  /** Semantic size; defaults to `'md'`. */
  size?: DatePickerSize;
  /** Prevents opening the calendar. */
  disabled?: boolean;
  /** Stable id for label association. */
  id?: string;
  /** Native `name` attribute (form submission). */
  name?: string;
  /** Locale for date formatting. */
  locale?: string;
}

const props = withDefaults(defineProps<Props>(), {
  modelValue: undefined,
  placeholder: 'Seleccionar fecha',
  minDate: undefined,
  maxDate: undefined,
  error: false,
  size: 'md',
  disabled: false,
  id: undefined,
  name: undefined,
  locale: 'es-MX',
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: string | null): void;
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

/** Parse ISO string to CalendarDate for Reka-UI. */
function parseIsoToCalendarDate(iso: string | null | undefined): DateValue | undefined {
  if (!iso) return undefined;
  const parts = iso.split('-');
  if (parts.length !== 3) return undefined;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(month) || isNaN(day)) return undefined;
  return new CalendarDate(year, month, day);
}

/** Convert CalendarDate back to ISO string. */
function calendarDateToIso(date: DateValue | undefined): string | null {
  if (!date) return null;
  const y = String(date.year).padStart(4, '0');
  const m = String(date.month).padStart(2, '0');
  const d = String(date.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const internalValue = computed(() => parseIsoToCalendarDate(props.modelValue));
const minValue = computed(() => parseIsoToCalendarDate(props.minDate));
const maxValue = computed(() => parseIsoToCalendarDate(props.maxDate));

/** Display text for the trigger button. */
const displayText = computed(() => {
  if (!props.modelValue) return props.placeholder;
  const date = parseIsoToCalendarDate(props.modelValue);
  if (!date) return props.placeholder;
  try {
    const jsDate = new Date(date.year, date.month - 1, date.day);
    return new Intl.DateTimeFormat(props.locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(jsDate);
  } catch {
    return props.modelValue;
  }
});

const isPlaceholder = computed(() => !props.modelValue);

function onValueChange(value: DateValue | undefined) {
  emit('update:modelValue', calendarDateToIso(value));
}
</script>

<template>
  <div class="datepicker-wrapper">
    <DatePickerRoot
      :model-value="internalValue"
      :min-value="minValue"
      :max-value="maxValue"
      :disabled="disabled"
      :locale="locale"
      @update:model-value="onValueChange"
    >
      <DatePickerField
        :id="triggerId"
        class="datepicker-trigger"
        :class="[
          `datepicker-trigger--${size}`,
          {
            'datepicker-trigger--error': hasError,
            'datepicker-trigger--disabled': disabled,
            'datepicker-trigger--placeholder': isPlaceholder,
          },
        ]"
        :aria-invalid="ariaInvalid"
        :aria-describedby="describedBy"
      >
        <DatePickerInput v-for="item in 3" :key="item" :part="item === 1 ? 'day' : item === 2 ? 'month' : 'year'" class="datepicker-input-segment" />
        <DatePickerTrigger
          class="datepicker-icon-trigger"
          :disabled="disabled"
        >
          <Icon name="Calendar" size="sm" class="datepicker-trigger__icon" />
        </DatePickerTrigger>
      </DatePickerField>

      <DatePickerContent class="datepicker-content" :side-offset="4">
        <DatePickerCalendar v-slot="{ weekDays, grid }">
          <DatePickerHeader class="datepicker-header">
            <DatePickerPrev class="datepicker-nav-btn">
              <Icon name="ChevronLeft" size="sm" />
            </DatePickerPrev>
            <DatePickerHeading class="datepicker-heading" />
            <DatePickerNext class="datepicker-nav-btn">
              <Icon name="ChevronRight" size="sm" />
            </DatePickerNext>
          </DatePickerHeader>

          <DatePickerGrid class="datepicker-grid">
            <DatePickerGridHead>
              <DatePickerGridRow class="datepicker-grid-row">
                <DatePickerHeadCell
                  v-for="day in weekDays"
                  :key="day"
                  class="datepicker-head-cell"
                >
                  {{ day }}
                </DatePickerHeadCell>
              </DatePickerGridRow>
            </DatePickerGridHead>
            <DatePickerGridBody>
              <DatePickerGridRow
                v-for="(week, weekIdx) in grid.rows"
                :key="`week-${weekIdx}`"
                class="datepicker-grid-row"
              >
                <DatePickerCell
                  v-for="day in week"
                  :key="day.toString()"
                  :date="day"
                  class="datepicker-cell"
                >
                  <DatePickerCellTrigger
                    :day="day"
                    class="datepicker-day"
                  />
                </DatePickerCell>
              </DatePickerGridRow>
            </DatePickerGridBody>
          </DatePickerGrid>
        </DatePickerCalendar>
      </DatePickerContent>
    </DatePickerRoot>

    <span
      v-if="errorMessage !== undefined"
      :id="errorId"
      class="datepicker-error"
      role="alert"
    >
      {{ errorMessage }}
    </span>
  </div>
</template>

<style scoped>
.datepicker-wrapper {
  display: inline-flex;
  flex-direction: column;
  width: 100%;
}

.datepicker-trigger {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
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

.datepicker-trigger:focus-within {
  border-color: var(--input-border-focus);
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: 0.0625rem;
}

.datepicker-trigger--error {
  border-color: var(--color-feedback-error-fg);
}

.datepicker-trigger--error:focus-within {
  border-color: var(--color-feedback-error-fg);
  outline-color: var(--color-feedback-error-fg);
}

.datepicker-trigger--disabled {
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
  cursor: not-allowed;
}

.datepicker-trigger--placeholder {
  color: var(--color-text-muted);
}

/* Size-specific padding + type scale */
.datepicker-trigger--sm {
  padding: var(--space-1) var(--space-2);
  font-size: var(--font-size-sm);
}

.datepicker-trigger--md {
  padding: var(--space-2) var(--space-3);
  font-size: var(--font-size-md);
}

.datepicker-trigger--lg {
  padding: var(--space-3) var(--space-4);
  font-size: var(--font-size-md);
}

.datepicker-input-segment {
  padding: 0 var(--space-1);
  border-radius: var(--radius-sm);
  outline: none;
}

.datepicker-input-segment:focus {
  background: var(--color-surface-subtle);
}

.datepicker-input-segment[data-placeholder] {
  color: var(--color-text-muted);
}

.datepicker-icon-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-left: auto;
  padding: var(--space-1);
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: var(--radius-sm);
}

.datepicker-icon-trigger:hover {
  color: var(--color-text-primary);
}

.datepicker-icon-trigger:focus {
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: 0.0625rem;
}

.datepicker-trigger__icon {
  flex-shrink: 0;
}

/* Calendar content */
.datepicker-content {
  background: var(--color-surface-base);
  border: 0.0625rem solid var(--color-border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  padding: var(--space-3);
  z-index: 50;
  animation: datepicker-fade-in var(--motion-duration-fast, 120ms) var(--motion-ease-standard, ease);
}

.datepicker-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: var(--space-2);
}

.datepicker-heading {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium, 500);
  color: var(--color-text-primary);
  text-transform: capitalize;
}

.datepicker-nav-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background-color var(--motion-duration-fast) var(--motion-ease-standard);
}

.datepicker-nav-btn:hover {
  background: var(--color-surface-subtle);
  color: var(--color-text-primary);
}

.datepicker-nav-btn:focus {
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: 0.0625rem;
}

.datepicker-grid {
  width: 100%;
  border-collapse: collapse;
}

.datepicker-grid-row {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
}

.datepicker-head-cell {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium, 500);
  color: var(--color-text-muted);
  text-align: center;
  padding: var(--space-1) 0;
  text-transform: capitalize;
}

.datepicker-cell {
  display: flex;
  align-items: center;
  justify-content: center;
}

.datepicker-day {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--color-text-primary);
  border: none;
  background: transparent;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: background-color var(--motion-duration-fast) var(--motion-ease-standard);
}

.datepicker-day:hover {
  background: var(--color-surface-subtle);
}

.datepicker-day:focus {
  outline: 0.125rem solid var(--color-focus-ring);
  outline-offset: 0.0625rem;
}

.datepicker-day[data-selected] {
  background: var(--color-action-primary-bg);
  color: var(--color-text-on-primary, #fff);
}

.datepicker-day[data-disabled] {
  color: var(--color-text-muted);
  cursor: not-allowed;
  opacity: 0.4;
}

.datepicker-day[data-outside-month] {
  color: var(--color-text-muted);
  opacity: 0.5;
}

.datepicker-day[data-today] {
  font-weight: var(--font-weight-bold, 700);
}

.datepicker-error {
  display: block;
  margin-top: var(--space-1);
  color: var(--color-feedback-error-fg);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-snug);
}

@keyframes datepicker-fade-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
