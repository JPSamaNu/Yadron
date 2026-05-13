/**
 * Toast Storybook stories (design §6.7, task 11.19 done-when).
 *
 * Covers:
 *   1. `Default`       — controls-driven single toast.
 *   2. `Variants`      — all four variants rendered side-by-side.
 *   3. `WithAction`    — toast with an action button.
 *   4. `WithDescription` — toast with title + description.
 *   5. `Stacking`      — multiple toasts stacked in the container.
 *   6. `AutoDismiss`   — demonstrates the auto-dismiss timer.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Toast from './Toast.vue';
import ToastContainer from './ToastContainer.vue';
import { useToast } from './useToast.js';

import type { ToastVariant } from './types.js';

interface ToastArgs {
  variant: ToastVariant;
  title: string;
  description: string | undefined;
  duration: number;
  actionLabel: string | undefined;
}

const VARIANTS: readonly ToastVariant[] = ['info', 'success', 'warning', 'error'] as const;

const meta: Meta<ToastArgs> = {
  title: 'Components/Toast',
  component: Toast,
  parameters: {
    docs: {
      description: {
        component:
          'Transient feedback notification. Top-right, auto-dismiss 4s (errors 8s). Supports variants, action buttons, and stacking via `useToast()` composable (design §6.7, requirement 31.1).',
      },
    },
  },
  argTypes: {
    variant: {
      control: { type: 'inline-radio' },
      options: VARIANTS,
      description: 'Semantic color variant.',
    },
    title: {
      control: 'text',
      description: 'Short headline.',
    },
    description: {
      control: 'text',
      description: 'Optional longer description.',
    },
    duration: {
      control: { type: 'number', min: 0, step: 1000 },
      description: 'Auto-dismiss duration in ms. 0 = persistent.',
    },
    actionLabel: {
      control: 'text',
      description: 'Optional action button label.',
    },
  },
  args: {
    variant: 'info',
    title: 'Guía creada exitosamente',
    description: undefined,
    duration: 4000,
    actionLabel: undefined,
  },
};

export default meta;

type Story = StoryObj<ToastArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Toast },
    setup() {
      return { args };
    },
    template: `
      <div style="position:relative;min-height:120px;padding:var(--space-4);">
        <Toast
          id="story-default"
          :variant="args.variant"
          :title="args.title"
          :description="args.description"
          :duration="0"
          :action-label="args.actionLabel"
        />
      </div>
    `,
  }),
};

export const Variants: Story = {
  name: 'Variants',
  parameters: {
    docs: {
      description: {
        story: 'All four semantic variants with their respective icons and border accents.',
      },
    },
  },
  render: () => ({
    components: { Toast },
    setup() {
      const variants = VARIANTS;
      const titles: Record<ToastVariant, string> = {
        info: 'Información actualizada',
        success: 'Guía creada exitosamente',
        warning: 'Saldo bajo',
        error: 'Error al generar CFDI',
      };
      return { variants, titles };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-3);padding:var(--space-4);">
        <Toast
          v-for="v in variants"
          :key="v"
          :id="'story-' + v"
          :variant="v"
          :title="titles[v]"
          :duration="0"
        />
      </div>
    `,
  }),
};

export const WithAction: Story = {
  name: 'With action',
  parameters: {
    docs: {
      description: {
        story: 'Toast with an action button for user interaction.',
      },
    },
  },
  render: () => ({
    components: { Toast },
    template: `
      <div style="padding:var(--space-4);">
        <Toast
          id="story-action"
          variant="warning"
          title="Saldo insuficiente"
          description="No tienes saldo suficiente para comprar esta guía."
          action-label="Recargar saldo"
          :duration="0"
        />
      </div>
    `,
  }),
};

export const WithDescription: Story = {
  name: 'With description',
  parameters: {
    docs: {
      description: {
        story: 'Toast with title and a longer description text.',
      },
    },
  },
  render: () => ({
    components: { Toast },
    template: `
      <div style="padding:var(--space-4);">
        <Toast
          id="story-desc"
          variant="success"
          title="Envío confirmado"
          description="Tu guía FedEx #123456789 ha sido generada. El número de rastreo estará disponible en breve."
          :duration="0"
        />
      </div>
    `,
  }),
};

export const Stacking: Story = {
  name: 'Stacking',
  parameters: {
    docs: {
      description: {
        story:
          'Multiple toasts stacked in the ToastContainer. Click the button to add toasts programmatically via `useToast()`.',
      },
    },
  },
  render: () => ({
    components: { ToastContainer },
    setup() {
      const toast = useToast();
      let count = 0;
      const variants: ToastVariant[] = ['info', 'success', 'warning', 'error'];

      function addToast() {
        const variant = variants[count % variants.length];
        toast.show({
          variant,
          title: `Notificación ${++count}`,
          description: `Esta es una notificación de tipo ${variant}.`,
        });
      }

      return { addToast };
    },
    template: `
      <div style="padding:var(--space-4);">
        <button
          type="button"
          style="padding:var(--space-2) var(--space-4);border-radius:var(--radius-md);border:1px solid var(--color-border-default);cursor:pointer;"
          @click="addToast"
        >
          Agregar toast
        </button>
        <ToastContainer />
      </div>
    `,
  }),
};

export const AutoDismiss: Story = {
  name: 'Auto-dismiss',
  parameters: {
    docs: {
      description: {
        story:
          'Demonstrates auto-dismiss behavior. Info/success/warning dismiss after 4s, errors after 8s. Hover to pause the timer.',
      },
    },
  },
  render: () => ({
    components: { ToastContainer },
    setup() {
      const toast = useToast();

      function showInfo() {
        toast.show({ variant: 'info', title: 'Se cierra en 4s', description: 'Pasa el cursor para pausar.' });
      }

      function showError() {
        toast.show({ variant: 'error', title: 'Se cierra en 8s', description: 'Los errores tienen más tiempo.' });
      }

      return { showInfo, showError };
    },
    template: `
      <div style="display:flex;gap:var(--space-3);padding:var(--space-4);">
        <button
          type="button"
          style="padding:var(--space-2) var(--space-4);border-radius:var(--radius-md);border:1px solid var(--color-border-default);cursor:pointer;"
          @click="showInfo"
        >
          Toast info (4s)
        </button>
        <button
          type="button"
          style="padding:var(--space-2) var(--space-4);border-radius:var(--radius-md);border:1px solid var(--color-border-default);cursor:pointer;"
          @click="showError"
        >
          Toast error (8s)
        </button>
        <ToastContainer />
      </div>
    `,
  }),
};
