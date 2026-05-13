/**
 * Checkbox Storybook stories (design §6.7, task 11.10 done-when).
 *
 * Covers the visual + behavioral states the design system contract
 * cares about:
 *
 *   - `Default`       — bare, unchecked, no label
 *   - `Checked`       — controlled, value true
 *   - `Indeterminate` — tri-state glyph + DOM flag
 *   - `Disabled`      — non-interactive, muted
 *   - `Error`         — error state with aria-invalid and message
 *   - `WithLabel`     — sibling label text
 *   - `WithSlotLabel` — label via default slot (rich content)
 *   - `GroupOfThree`  — three independent uncontrolled checkboxes,
 *     demonstrating that each owns its own state without a parent ref
 */

import { ref } from 'vue';
import type { Meta, StoryObj } from '@storybook/vue3';

import Checkbox from './Checkbox.vue';
import type { CheckboxProps } from './types.js';

const meta: Meta<CheckboxProps> = {
  title: 'Components/Checkbox',
  component: Checkbox,
  parameters: {
    docs: {
      description: {
        component:
          'Boolean input with controlled (`v-model`) and uncontrolled (`defaultChecked`) modes. Supports an indeterminate tri-state for "select all" affordances, error state with `aria-invalid`, and a label slot for rich content (design §6.7, requirement 31.1).',
      },
    },
  },
  argTypes: {
    modelValue: { control: 'boolean' },
    defaultChecked: { control: 'boolean' },
    label: { control: 'text' },
    disabled: { control: 'boolean' },
    indeterminate: { control: 'boolean' },
    error: { control: 'text' },
    name: { control: 'text' },
    value: { control: 'text' },
    id: { control: 'text' },
  },
  args: {},
};

export default meta;

type Story = StoryObj<CheckboxProps>;

export const Default: Story = {};

export const Checked: Story = {
  args: {
    modelValue: true,
    label: 'Recordarme en este dispositivo',
  },
};

export const Indeterminate: Story = {
  args: {
    indeterminate: true,
    label: 'Seleccionar todos',
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    modelValue: true,
    label: 'No disponible en tu plan',
  },
};

export const Error: Story = {
  args: {
    error: 'Debes aceptar los términos y condiciones',
    label: 'Acepto los términos',
  },
};

export const ErrorBoolean: Story = {
  name: 'Error (boolean, no message)',
  args: {
    error: true,
    label: 'Campo requerido',
  },
};

export const WithLabel: Story = {
  args: {
    label: 'Suscribirme a la newsletter mensual',
  },
};

export const WithSlotLabel: Story = {
  name: 'With slot label (rich content)',
  parameters: {
    docs: {
      description: {
        story:
          'The default slot allows rich label content (links, bold text, etc.) instead of a plain string prop.',
      },
    },
  },
  render: () => ({
    components: { Checkbox },
    template: `
      <Checkbox>
        <span>Acepto los <a href="#" style="color:var(--color-action-primary-bg);text-decoration:underline;">términos y condiciones</a></span>
      </Checkbox>
    `,
  }),
};

export const GroupOfThree: Story = {
  name: 'Group of three (independent state)',
  parameters: {
    docs: {
      description: {
        story:
          'Three uncontrolled checkboxes. Clicking one toggles that checkbox only — each owns its own state with no parent ref wiring.',
      },
    },
  },
  render: () => ({
    components: { Checkbox },
    setup() {
      const logs = ref<string[]>([]);
      function track(label: string, next: boolean): void {
        logs.value = [...logs.value, `${label} → ${String(next)}`].slice(-5);
      }
      return { logs, track };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-3);font-family:var(--font-family-sans);">
        <Checkbox
          label="Notificaciones por correo"
          :default-checked="true"
          @update:modelValue="(v) => track('correo', v)"
        />
        <Checkbox
          label="Notificaciones push"
          @update:modelValue="(v) => track('push', v)"
        />
        <Checkbox
          label="Resumen semanal"
          :default-checked="false"
          @update:modelValue="(v) => track('semanal', v)"
        />
        <pre style="
          margin-top:var(--space-3);
          padding:var(--space-3);
          background:var(--color-surface-subtle);
          border:1px solid var(--color-border-subtle);
          border-radius:var(--radius-md);
          font-family:var(--font-family-mono);
          font-size:var(--font-size-sm);
          color:var(--color-text-muted);
        ">{{ logs.length ? logs.join('\\n') : 'Interact with the checkboxes above…' }}</pre>
      </div>
    `,
  }),
};
