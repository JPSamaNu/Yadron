/**
 * Stepper Storybook stories (design §6.7, §6.10, task 11.32).
 *
 * Covers:
 *   1. `Default`          — controls-driven 3-step stepper.
 *   2. `ThreeStep`        — basic 3-step progression at step 2.
 *   3. `FiveStepOnboarding` — 5-step onboarding flow with descriptions.
 *   4. `WithDescriptions` — steps with optional description text.
 *   5. `AllDone`          — all steps completed.
 *   6. `ErrorState`       — a step in error status.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Stepper from './Stepper.vue';

import type { StepItem, StepperOrientation } from './types.js';

interface StepperArgs {
  items: StepItem[];
  currentStep: number;
  orientation: StepperOrientation;
}

const meta: Meta<StepperArgs> = {
  title: 'Components/Stepper',
  component: Stepper,
  parameters: {
    docs: {
      description: {
        component:
          'Multi-step progression indicator. Non-interactive — used for onboarding and multi-stage operations. Steps derive their status from `currentStep` unless explicitly overridden via `StepItem.status` (design §6.7, §6.10, requirements 31.1, 21.4).',
      },
    },
  },
  argTypes: {
    currentStep: {
      control: { type: 'number', min: 0 },
      description: 'Zero-based index of the current active step.',
    },
    orientation: {
      control: { type: 'inline-radio' },
      options: ['horizontal', 'vertical'] as const,
      description: 'Layout orientation.',
    },
  },
  args: {
    currentStep: 1,
    orientation: 'horizontal',
    items: [
      { label: 'Cuenta' },
      { label: 'Verificación' },
      { label: 'Completado' },
    ],
  },
};

export default meta;

type Story = StoryObj<StepperArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Stepper },
    setup() {
      return { args };
    },
    template: `
      <div style="max-width: 600px; padding: var(--space-6);">
        <Stepper
          :items="args.items"
          :current-step="args.currentStep"
          :orientation="args.orientation"
        />
      </div>
    `,
  }),
};

export const ThreeStep: Story = {
  name: '3-step',
  parameters: {
    docs: {
      description: {
        story: 'Basic 3-step progression with the second step active.',
      },
    },
  },
  args: {
    items: [
      { label: 'Datos personales' },
      { label: 'Dirección' },
      { label: 'Confirmación' },
    ],
    currentStep: 1,
    orientation: 'horizontal',
  },
  render: (args) => ({
    components: { Stepper },
    setup() {
      return { args };
    },
    template: `
      <div style="max-width: 600px; padding: var(--space-6);">
        <Stepper
          :items="args.items"
          :current-step="args.currentStep"
          :orientation="args.orientation"
        />
      </div>
    `,
  }),
};

export const FiveStepOnboarding: Story = {
  name: '5-step onboarding',
  parameters: {
    docs: {
      description: {
        story:
          'The 5-step onboarding flow from design §6.10. Non-interactive horizontal stepper at the top of the 560px centered card.',
      },
    },
  },
  args: {
    items: [
      { label: 'Email', description: 'Correo electrónico' },
      { label: 'Verificación', description: 'Confirma tu email' },
      { label: 'Contraseña', description: 'Crea tu contraseña' },
      { label: 'Dirección', description: 'Dirección del remitente' },
      { label: 'Listo', description: 'Primera cotización' },
    ],
    currentStep: 2,
    orientation: 'horizontal',
  },
  render: (args) => ({
    components: { Stepper },
    setup() {
      return { args };
    },
    template: `
      <div style="max-width: 560px; padding: var(--space-6); margin: 0 auto; background: var(--color-surface-default); border-radius: var(--radius-lg);">
        <Stepper
          :items="args.items"
          :current-step="args.currentStep"
          :orientation="args.orientation"
        />
      </div>
    `,
  }),
};

export const WithDescriptions: Story = {
  name: 'With descriptions',
  parameters: {
    docs: {
      description: {
        story: 'Steps with optional description text rendered below the label.',
      },
    },
  },
  args: {
    items: [
      { label: 'Reservando saldo', description: 'Verificando fondos disponibles' },
      { label: 'Contratando carrier', description: 'Comunicación con la paquetería' },
      { label: 'Guía generada', description: 'Descarga disponible' },
    ],
    currentStep: 1,
    orientation: 'horizontal',
  },
  render: (args) => ({
    components: { Stepper },
    setup() {
      return { args };
    },
    template: `
      <div style="max-width: 600px; padding: var(--space-6);">
        <Stepper
          :items="args.items"
          :current-step="args.currentStep"
          :orientation="args.orientation"
        />
      </div>
    `,
  }),
};

export const AllDone: Story = {
  name: 'All done',
  parameters: {
    docs: {
      description: {
        story: 'All steps completed — every indicator shows a check icon.',
      },
    },
  },
  args: {
    items: [
      { label: 'Cuenta' },
      { label: 'Verificación' },
      { label: 'Completado' },
    ],
    currentStep: 3, // beyond last index → all done
    orientation: 'horizontal',
  },
  render: (args) => ({
    components: { Stepper },
    setup() {
      return { args };
    },
    template: `
      <div style="max-width: 600px; padding: var(--space-6);">
        <Stepper
          :items="args.items"
          :current-step="args.currentStep"
          :orientation="args.orientation"
        />
      </div>
    `,
  }),
};

export const ErrorState: Story = {
  name: 'Error state',
  parameters: {
    docs: {
      description: {
        story: 'A step with explicit `error` status override.',
      },
    },
  },
  args: {
    items: [
      { label: 'Reservando saldo', status: 'done' },
      { label: 'Contratando carrier', status: 'error' },
      { label: 'Guía generada' },
    ],
    currentStep: 1,
    orientation: 'horizontal',
  },
  render: (args) => ({
    components: { Stepper },
    setup() {
      return { args };
    },
    template: `
      <div style="max-width: 600px; padding: var(--space-6);">
        <Stepper
          :items="args.items"
          :current-step="args.currentStep"
          :orientation="args.orientation"
        />
      </div>
    `,
  }),
};
