/**
 * Select Storybook stories (design §6.7, task 11.9 done-when).
 *
 * Each story covers a distinct axis of the component API:
 *
 *   - `Default`      — controls playground with all props
 *   - `Sizes`        — sm/md/lg grid for vertical rhythm verification
 *   - `Placeholder`  — empty state with placeholder text
 *   - `ManyOptions`  — scrollable list with 20+ options
 *   - `Error`        — error state with message + red border
 *   - `Disabled`     — muted surface + cursor + no interaction
 */

import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';

import Select from './Select.vue';
import type { SelectOption, SelectSize } from './types.js';

const sampleOptions: SelectOption[] = [
  { value: 'fedex', label: 'FedEx' },
  { value: 'estafeta', label: 'Estafeta' },
  { value: 'dhl', label: 'DHL Express' },
  { value: 'redpack', label: 'Redpack' },
  { value: 'ups', label: 'UPS', disabled: true },
];

interface SelectArgs {
  options: SelectOption[];
  modelValue?: string;
  placeholder?: string;
  size: SelectSize;
  disabled: boolean;
  error?: string | boolean;
  name?: string;
}

const meta: Meta<SelectArgs> = {
  title: 'Components/Select',
  component: Select,
  parameters: {
    docs: {
      description: {
        component:
          'Accessible single-value dropdown built on Reka-UI primitives. Supports keyboard navigation, typeahead, and portal rendering. Sets `aria-invalid="true"` when `error` is truthy (design §6.7, requirement 26.7).',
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
  },
  args: {
    options: sampleOptions,
    size: 'md',
    disabled: false,
    placeholder: 'Selecciona una paquetería…',
  },
  render: (args) => ({
    components: { Select },
    setup() {
      const value = ref(args.modelValue);
      return { args, value };
    },
    template: `
      <div style="max-width:20rem;">
        <Select v-bind="args" v-model="value" />
        <p style="margin-top:var(--space-2);font-size:var(--font-size-sm);color:var(--color-text-muted);">
          Selected: {{ value ?? '(none)' }}
        </p>
      </div>
    `,
  }),
};

export default meta;

type Story = StoryObj<SelectArgs>;

export const Default: Story = {};

export const Sizes: Story = {
  render: (args) => ({
    components: { Select },
    setup() {
      const sm = ref<string | undefined>(undefined);
      const md = ref<string | undefined>(undefined);
      const lg = ref<string | undefined>(undefined);
      return { args, sm, md, lg };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-3);max-width:20rem;">
        <Select v-bind="args" size="sm" v-model="sm" placeholder="sm" />
        <Select v-bind="args" size="md" v-model="md" placeholder="md" />
        <Select v-bind="args" size="lg" v-model="lg" placeholder="lg" />
      </div>
    `,
  }),
};

export const Placeholder: Story = {
  args: {
    placeholder: 'Elige un servicio de envío…',
  },
};

export const ManyOptions: Story = {
  name: 'Many options',
  args: {
    options: Array.from({ length: 25 }, (_, i) => ({
      value: `option-${i + 1}`,
      label: `Opción ${i + 1}`,
    })),
    placeholder: 'Selecciona una opción…',
  },
};

export const Error: Story = {
  args: {
    error: 'Debes seleccionar una paquetería',
    placeholder: 'Selecciona…',
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    modelValue: 'fedex',
  },
};
