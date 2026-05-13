/**
 * Input Storybook stories (design §6.7, task 11.8 done-when).
 *
 * Each story hits a distinct axis of the component API so visual review
 * and axe-core runs cover the full surface without duplicate snapshots:
 *
 *   - `Default`        — controls playground mirroring the props
 *   - `Sizes`          — sm/md/lg grid, used to verify vertical rhythm
 *                        against Button in FormField compositions
 *   - `WithPrefixIcon` — Lucide `Search` icon routed through `Icon.vue`
 *   - `WithSuffix`     — plain-text unit suffix (`kg`) — the other
 *                        adornment code path
 *   - `Error`          — truthy string error → `role="alert"` message
 *                        + red border/focus ring
 *   - `Password`       — `type="password"`, password manager autocomplete
 *   - `Disabled`       — muted surface + cursor + no focus ring
 */

import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';

import Input from './Input.vue';

type InputSize = 'sm' | 'md' | 'lg';
type InputType = 'text' | 'email' | 'password' | 'number' | 'tel' | 'url';

interface InputArgs {
  type: InputType;
  modelValue?: string | number;
  placeholder?: string;
  error?: string | boolean;
  prefix?: string;
  prefixIcon?: string;
  suffix?: string;
  suffixIcon?: string;
  size: InputSize;
  disabled: boolean;
  name?: string;
  autocomplete?: string;
}

const meta: Meta<InputArgs> = {
  title: 'Components/Input',
  component: Input,
  parameters: {
    docs: {
      description: {
        component:
          'Text entry primitive. Native `<input>` wrapped in a shell that hosts optional text or icon adornments. Sets `aria-invalid="true"` when `error` is truthy (design §6.7, requirement 26.7).',
      },
    },
  },
  argTypes: {
    type: {
      control: { type: 'select' },
      options: ['text', 'email', 'password', 'number', 'tel', 'url'],
    },
    size: {
      control: { type: 'inline-radio' },
      options: ['sm', 'md', 'lg'] as const,
    },
    error: {
      control: 'text',
      description:
        'Truthy → aria-invalid. Non-empty string renders as a role="alert" message below.',
    },
    prefix: { control: 'text' },
    prefixIcon: { control: 'text' },
    suffix: { control: 'text' },
    suffixIcon: { control: 'text' },
    disabled: { control: 'boolean' },
    placeholder: { control: 'text' },
    autocomplete: { control: 'text' },
  },
  args: {
    type: 'text',
    size: 'md',
    disabled: false,
    placeholder: 'Escribe aquí…',
  },
  render: (args) => ({
    components: { Input },
    setup() {
      const value = ref(args.modelValue ?? '');
      return { args, value };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-2);max-width:24rem;">
        <Input v-bind="args" v-model="value" />
      </div>
    `,
  }),
};

export default meta;

type Story = StoryObj<InputArgs>;

export const Default: Story = {};

export const Sizes: Story = {
  render: (args) => ({
    components: { Input },
    setup() {
      const sm = ref('Small');
      const md = ref('Medium');
      const lg = ref('Large');
      return { args, sm, md, lg };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-3);max-width:24rem;">
        <Input v-bind="args" size="sm" v-model="sm" placeholder="sm" />
        <Input v-bind="args" size="md" v-model="md" placeholder="md" />
        <Input v-bind="args" size="lg" v-model="lg" placeholder="lg" />
      </div>
    `,
  }),
};

export const WithPrefixIcon: Story = {
  name: 'With prefix icon',
  args: {
    prefixIcon: 'Search',
    placeholder: 'Buscar envíos…',
  },
};

export const WithSuffix: Story = {
  name: 'With suffix',
  args: {
    suffix: 'kg',
    type: 'number',
    placeholder: '0.00',
  },
};

export const Error: Story = {
  args: {
    error: 'El correo es requerido',
    placeholder: 'tu@correo.com',
    type: 'email',
  },
};

export const Password: Story = {
  args: {
    type: 'password',
    placeholder: '••••••••',
    autocomplete: 'current-password',
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    modelValue: 'No editable',
  },
};
