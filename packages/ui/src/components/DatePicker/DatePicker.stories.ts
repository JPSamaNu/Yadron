/**
 * DatePicker Storybook stories (design §6.7, task 11.34 done-when).
 *
 * Each story covers a distinct axis of the component API:
 *
 *   - `Default`      — controls playground with all props
 *   - `WithMinMax`   — constrained date range
 *   - `WithError`    — error state with message + red border
 *   - `Preselected`  — pre-filled date value
 */

import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';

import DatePicker from './DatePicker.vue';
import type { DatePickerSize } from './types.js';

interface DatePickerArgs {
  modelValue?: string | null;
  placeholder?: string;
  minDate?: string;
  maxDate?: string;
  size: DatePickerSize;
  disabled: boolean;
  error?: string | boolean;
  locale?: string;
}

const meta: Meta<DatePickerArgs> = {
  title: 'Components/DatePicker',
  component: DatePicker,
  parameters: {
    docs: {
      description: {
        component:
          'Accessible date picker with calendar dropdown built on Reka-UI primitives. Supports keyboard navigation, min/max constraints, and locale-aware formatting. Sets `aria-invalid="true"` when `error` is truthy (design §6.7, requirement 26.6).',
      },
    },
  },
  argTypes: {
    size: {
      control: { type: 'inline-radio' },
      options: ['sm', 'md', 'lg'] as const,
    },
    error: {
      control: 'text',
      description:
        'Truthy → aria-invalid. Non-empty string renders as a role="alert" message below.',
    },
    disabled: { control: 'boolean' },
    placeholder: { control: 'text' },
    minDate: { control: 'text' },
    maxDate: { control: 'text' },
    locale: { control: 'text' },
  },
  args: {
    size: 'md',
    disabled: false,
    placeholder: 'Seleccionar fecha',
    locale: 'es-MX',
  },
  render: (args) => ({
    components: { DatePicker },
    setup() {
      const value = ref(args.modelValue ?? null);
      return { args, value };
    },
    template: `
      <div style="max-width:20rem;">
        <DatePicker v-bind="args" v-model="value" />
        <p style="margin-top:var(--space-2);font-size:var(--font-size-sm);color:var(--color-text-muted);">
          Selected: {{ value ?? '(none)' }}
        </p>
      </div>
    `,
  }),
};

export default meta;

type Story = StoryObj<DatePickerArgs>;

export const Default: Story = {};

export const WithMinMax: Story = {
  name: 'With min/max',
  args: {
    minDate: '2025-01-01',
    maxDate: '2025-12-31',
    placeholder: 'Fecha en 2025…',
  },
};

export const WithError: Story = {
  name: 'With error',
  args: {
    error: 'La fecha es requerida',
    placeholder: 'Seleccionar fecha',
  },
};

export const Preselected: Story = {
  args: {
    modelValue: '2025-06-15',
  },
};
