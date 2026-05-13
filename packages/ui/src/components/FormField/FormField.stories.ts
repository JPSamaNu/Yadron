/**
 * FormField Storybook stories (design §6.7, task 11.33).
 *
 * Each story exercises a distinct axis of the component API:
 *
 *   - `WithInput`      — default usage pairing FormField with Input
 *   - `WithSelect`     — demonstrates Select inside FormField
 *   - `Required`       — required indicator (asterisk) visible
 *   - `WithError`      — error message replaces helper text, role="alert"
 *   - `WithHelperText` — muted helper text below the input
 */

import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';

import FormField from './FormField.vue';
import { Input } from '../Input/index.js';
import { Select } from '../Select/index.js';

interface FormFieldArgs {
  label: string;
  required?: boolean;
  helperText?: string;
  error?: string;
}

const meta: Meta<FormFieldArgs> = {
  title: 'Components/FormField',
  component: FormField,
  parameters: {
    docs: {
      description: {
        component:
          'Form field wrapper pairing Label + Input/Select/etc + HelperText + ErrorText + RequiredIndicator. All forms built from FormField, never naked inputs with sibling labels (design §6.7).',
      },
    },
  },
  argTypes: {
    label: { control: 'text' },
    required: { control: 'boolean' },
    helperText: { control: 'text' },
    error: { control: 'text' },
  },
  args: {
    label: 'Correo electrónico',
    required: false,
    helperText: '',
    error: '',
  },
};

export default meta;

type Story = StoryObj<FormFieldArgs>;

export const WithInput: Story = {
  name: 'With Input',
  render: (args) => ({
    components: { FormField, Input },
    setup() {
      const value = ref('');
      return { args, value };
    },
    template: `
      <div style="max-width:24rem;">
        <FormField v-bind="args" v-slot="{ id, describedBy }">
          <Input :id="id" :aria-describedby="describedBy" v-model="value" placeholder="tu@correo.com" />
        </FormField>
      </div>
    `,
  }),
};

export const WithSelect: Story = {
  name: 'With Select',
  args: {
    label: 'Paquetería',
    helperText: 'Selecciona tu carrier preferido.',
  },
  render: (args) => ({
    components: { FormField, Select },
    setup() {
      const value = ref('');
      const options = [
        { value: 'fedex', label: 'FedEx' },
        { value: 'estafeta', label: 'Estafeta' },
        { value: 'dhl', label: 'DHL' },
      ];
      return { args, value, options };
    },
    template: `
      <div style="max-width:24rem;">
        <FormField v-bind="args" v-slot="{ id, describedBy }">
          <Select :id="id" :options="options" v-model="value" placeholder="Elige una opción" :use-portal="false" />
        </FormField>
      </div>
    `,
  }),
};

export const Required: Story = {
  args: {
    label: 'RFC',
    required: true,
    helperText: 'Tu Registro Federal de Contribuyentes.',
  },
  render: (args) => ({
    components: { FormField, Input },
    setup() {
      const value = ref('');
      return { args, value };
    },
    template: `
      <div style="max-width:24rem;">
        <FormField v-bind="args" v-slot="{ id, describedBy }">
          <Input :id="id" :aria-describedby="describedBy" v-model="value" placeholder="XAXX010101000" />
        </FormField>
      </div>
    `,
  }),
};

export const WithError: Story = {
  name: 'With Error',
  args: {
    label: 'Correo electrónico',
    required: true,
    error: 'El correo electrónico es requerido.',
  },
  render: (args) => ({
    components: { FormField, Input },
    setup() {
      const value = ref('');
      return { args, value };
    },
    template: `
      <div style="max-width:24rem;">
        <FormField v-bind="args" v-slot="{ id, describedBy }">
          <Input :id="id" :aria-describedby="describedBy" v-model="value" error placeholder="tu@correo.com" />
        </FormField>
      </div>
    `,
  }),
};

export const WithHelperText: Story = {
  name: 'With Helper Text',
  args: {
    label: 'Código postal',
    helperText: 'Ingresa los 5 dígitos de tu código postal.',
  },
  render: (args) => ({
    components: { FormField, Input },
    setup() {
      const value = ref('');
      return { args, value };
    },
    template: `
      <div style="max-width:24rem;">
        <FormField v-bind="args" v-slot="{ id, describedBy }">
          <Input :id="id" :aria-describedby="describedBy" v-model="value" placeholder="01000" />
        </FormField>
      </div>
    `,
  }),
};
