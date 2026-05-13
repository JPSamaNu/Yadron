/**
 * Radio & RadioGroup Storybook stories (design §6.7, task 11.11).
 *
 * Covers the visual + behavioral states:
 *   - `Default`        — single unchecked radio
 *   - `Checked`        — single radio with matching modelValue
 *   - `Disabled`       — non-interactive, muted
 *   - `Error`          — error state with aria-invalid and message
 *   - `WithLabel`      — label text via prop
 *   - `WithSlotLabel`  — label via default slot (rich content)
 *   - `Group`          — RadioGroup managing multiple radios
 *   - `GroupDisabled`  — entire group disabled
 *   - `GroupError`     — group-level error message
 */

import { ref } from 'vue';
import type { Meta, StoryObj } from '@storybook/vue3';

import Radio from './Radio.vue';
import RadioGroup from './RadioGroup.vue';
import type { RadioProps } from './types.js';

const meta: Meta<RadioProps> = {
  title: 'Components/Radio',
  component: Radio,
  parameters: {
    docs: {
      description: {
        component:
          'Radio button input for single-value selection within a group. Supports standalone usage with explicit `name` + `v-model`, or as a child of `RadioGroup` which provides shared context via inject (design §6.7, requirement 31.1).',
      },
    },
  },
  argTypes: {
    modelValue: { control: 'text' },
    value: { control: 'text' },
    name: { control: 'text' },
    label: { control: 'text' },
    disabled: { control: 'boolean' },
    error: { control: 'text' },
    id: { control: 'text' },
  },
  args: {
    value: 'option-a',
    name: 'demo',
  },
};

export default meta;

type Story = StoryObj<RadioProps>;

export const Default: Story = {
  args: {
    label: 'Opción A',
  },
};

export const Checked: Story = {
  args: {
    modelValue: 'option-a',
    value: 'option-a',
    label: 'Opción seleccionada',
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    modelValue: 'option-a',
    value: 'option-a',
    label: 'No disponible',
  },
};

export const Error: Story = {
  args: {
    error: 'Debes seleccionar una opción',
    label: 'Opción con error',
    value: 'option-a',
  },
};

export const WithLabel: Story = {
  args: {
    label: 'Envío estándar (3-5 días)',
    value: 'standard',
  },
};

export const WithSlotLabel: Story = {
  name: 'With slot label (rich content)',
  render: () => ({
    components: { Radio },
    template: `
      <Radio value="express" name="shipping">
        <span><strong>Envío express</strong> — entrega en 24h</span>
      </Radio>
    `,
  }),
};

export const Group: Story = {
  name: 'RadioGroup',
  parameters: {
    docs: {
      description: {
        story:
          'RadioGroup manages the shared `name` and `v-model` for child Radio components. Selecting one radio deselects the others.',
      },
    },
  },
  render: () => ({
    components: { Radio, RadioGroup },
    setup() {
      const selected = ref('standard');
      return { selected };
    },
    template: `
      <div style="font-family:var(--font-family-sans);">
        <RadioGroup v-model="selected" name="shipping" legend="Tipo de envío">
          <Radio value="standard" label="Estándar (3-5 días)" />
          <Radio value="express" label="Express (24h)" />
          <Radio value="same-day" label="Mismo día" />
        </RadioGroup>
        <p style="margin-top:var(--space-4);font-size:var(--font-size-sm);color:var(--color-text-muted);">
          Seleccionado: {{ selected }}
        </p>
      </div>
    `,
  }),
};

export const GroupDisabled: Story = {
  name: 'RadioGroup (disabled)',
  render: () => ({
    components: { Radio, RadioGroup },
    setup() {
      const selected = ref('express');
      return { selected };
    },
    template: `
      <RadioGroup v-model="selected" name="shipping-disabled" legend="Tipo de envío" :disabled="true">
        <Radio value="standard" label="Estándar (3-5 días)" />
        <Radio value="express" label="Express (24h)" />
        <Radio value="same-day" label="Mismo día" />
      </RadioGroup>
    `,
  }),
};

export const GroupError: Story = {
  name: 'RadioGroup (error)',
  render: () => ({
    components: { Radio, RadioGroup },
    setup() {
      const selected = ref<string | undefined>(undefined);
      return { selected };
    },
    template: `
      <RadioGroup v-model="selected" name="shipping-error" legend="Tipo de envío" error="Selecciona un método de envío">
        <Radio value="standard" label="Estándar (3-5 días)" />
        <Radio value="express" label="Express (24h)" />
        <Radio value="same-day" label="Mismo día" />
      </RadioGroup>
    `,
  }),
};
