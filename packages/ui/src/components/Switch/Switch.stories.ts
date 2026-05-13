/**
 * Switch Storybook stories (design §6.7, task 11.12 done-when).
 *
 * Covers the visual + behavioral states:
 *
 *   - `Default`      — off state, no label
 *   - `On`           — controlled, value true
 *   - `Off`          — controlled, value false
 *   - `Disabled`     — non-interactive, muted
 *   - `DisabledOn`   — disabled while checked
 *   - `SizeSm`       — small variant
 *   - `SizeMd`       — medium variant (default)
 *   - `WithLabel`    — label text to the right
 *   - `WithSlotLabel`— label via default slot (rich content)
 */

import { ref } from 'vue';
import type { Meta, StoryObj } from '@storybook/vue3';

import Switch from './Switch.vue';
import type { SwitchProps } from './types.js';

const meta: Meta<SwitchProps> = {
  title: 'Components/Switch',
  component: Switch,
  parameters: {
    docs: {
      description: {
        component:
          'Binary toggle for settings with immediate effect. Uses `role="switch"` with `aria-checked` for accessibility. Supports sm/md sizes and a label slot (design §6.7, requirement 31.1).',
      },
    },
  },
  argTypes: {
    modelValue: { control: 'boolean' },
    label: { control: 'text' },
    disabled: { control: 'boolean' },
    size: { control: 'select', options: ['sm', 'md'] },
    id: { control: 'text' },
  },
  args: {
    size: 'md',
  },
};

export default meta;

type Story = StoryObj<SwitchProps>;

export const Default: Story = {};

export const On: Story = {
  args: {
    modelValue: true,
    label: 'Activado',
  },
};

export const Off: Story = {
  args: {
    modelValue: false,
    label: 'Desactivado',
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    modelValue: false,
    label: 'No disponible',
  },
};

export const DisabledOn: Story = {
  name: 'Disabled (on)',
  args: {
    disabled: true,
    modelValue: true,
    label: 'Siempre activo',
  },
};

export const SizeSm: Story = {
  name: 'Size: sm',
  args: {
    size: 'sm',
    modelValue: true,
    label: 'Compacto',
  },
};

export const SizeMd: Story = {
  name: 'Size: md',
  args: {
    size: 'md',
    modelValue: true,
    label: 'Normal',
  },
};

export const WithLabel: Story = {
  args: {
    label: 'Recibir notificaciones por correo',
    modelValue: false,
  },
};

export const WithSlotLabel: Story = {
  name: 'With slot label (rich content)',
  parameters: {
    docs: {
      description: {
        story:
          'The default slot allows rich label content instead of a plain string prop.',
      },
    },
  },
  render: () => ({
    components: { Switch },
    setup() {
      const enabled = ref(false);
      return { enabled };
    },
    template: `
      <Switch v-model="enabled">
        <span>Activar <strong>modo oscuro</strong></span>
      </Switch>
    `,
  }),
};

export const Interactive: Story = {
  name: 'Interactive (toggle demo)',
  parameters: {
    docs: {
      description: {
        story: 'Demonstrates two-way binding with v-model.',
      },
    },
  },
  render: () => ({
    components: { Switch },
    setup() {
      const notifications = ref(true);
      const darkMode = ref(false);
      return { notifications, darkMode };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);font-family:var(--font-family-sans);">
        <Switch v-model="notifications" label="Notificaciones push" />
        <Switch v-model="darkMode" size="sm" label="Modo oscuro" />
        <pre style="
          margin-top:var(--space-3);
          padding:var(--space-3);
          background:var(--color-surface-subtle);
          border:1px solid var(--color-border-subtle);
          border-radius:var(--radius-md);
          font-family:var(--font-family-mono);
          font-size:var(--font-size-sm);
          color:var(--color-text-muted);
        ">notifications: {{ notifications }}
darkMode: {{ darkMode }}</pre>
      </div>
    `,
  }),
};
