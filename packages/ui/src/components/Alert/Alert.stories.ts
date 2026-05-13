/**
 * Alert Storybook stories (design §6.7, task 11.18 done-when).
 *
 * Covers the full surface of the component:
 *
 *   1. `Default`       — controls-driven single alert for a11y review.
 *   2. `Variants`      — all four color roles rendered stacked.
 *   3. `WithTitle`     — title + body content across variants.
 *   4. `Dismissible`   — close button visible and functional.
 *   5. `CustomIcon`    — overriding the default variant icon.
 *   6. `BodyOnly`      — no title, just slot content.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Alert from './Alert.vue';

import type { AlertVariant } from './types.js';

interface AlertArgs {
  variant: AlertVariant;
  title: string | undefined;
  dismissible: boolean;
  icon: string | undefined;
  body: string;
}

const VARIANTS: readonly AlertVariant[] = ['info', 'success', 'warning', 'error'] as const;

const meta: Meta<AlertArgs> = {
  title: 'Components/Alert',
  component: Alert,
  parameters: {
    docs: {
      description: {
        component:
          'Inline feedback block for persistent messages. Never used for transient feedback (use Toast). Variants resolve through alias tokens so dark mode works automatically (design §6.7, requirements 31.1 and 39.2).',
      },
    },
  },
  argTypes: {
    variant: {
      control: { type: 'inline-radio' },
      options: VARIANTS,
      description: 'Semantic color role. Determines icon, colors, and ARIA role.',
    },
    title: {
      control: 'text',
      description: 'Optional bold title above the body content.',
    },
    dismissible: {
      control: 'boolean',
      description: 'Shows a close button that emits `dismiss`.',
    },
    icon: {
      control: 'text',
      description: 'Lucide icon name (PascalCase) to override the default variant icon.',
    },
    body: {
      control: 'text',
      description: 'Slot content for the single-alert story.',
    },
  },
  args: {
    variant: 'info',
    title: undefined,
    dismissible: false,
    icon: undefined,
    body: 'Este es un mensaje informativo para el usuario.',
  },
};

export default meta;

type Story = StoryObj<AlertArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Alert },
    setup() {
      return { args };
    },
    template: `
      <Alert
        :variant="args.variant"
        :title="args.title"
        :dismissible="args.dismissible"
        :icon="args.icon"
      >
        {{ args.body }}
      </Alert>
    `,
  }),
};

export const Variants: Story = {
  name: 'Variants',
  parameters: {
    docs: {
      description: {
        story:
          'All four semantic variants stacked. Flip the preview theme toolbar to dark to verify contrast.',
      },
    },
  },
  render: () => ({
    components: { Alert },
    setup() {
      const items = [
        { variant: 'info', body: 'Tu envío está siendo procesado.' },
        { variant: 'success', body: 'La guía fue generada exitosamente.' },
        { variant: 'warning', body: 'Tu saldo es bajo. Recarga pronto.' },
        { variant: 'error', body: 'No se pudo conectar con la paquetería.' },
      ];
      return { items };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);">
        <Alert
          v-for="item in items"
          :key="item.variant"
          :variant="item.variant"
        >
          {{ item.body }}
        </Alert>
      </div>
    `,
  }),
};

export const WithTitle: Story = {
  name: 'With title',
  parameters: {
    docs: {
      description: {
        story: 'Each variant with a bold title above the body content.',
      },
    },
  },
  render: () => ({
    components: { Alert },
    setup() {
      const items = [
        { variant: 'info', title: 'Información', body: 'Tu envío está siendo procesado.' },
        { variant: 'success', title: 'Éxito', body: 'La guía fue generada exitosamente.' },
        { variant: 'warning', title: 'Advertencia', body: 'Tu saldo es bajo. Recarga pronto.' },
        { variant: 'error', title: 'Error', body: 'No se pudo conectar con la paquetería.' },
      ];
      return { items };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);">
        <Alert
          v-for="item in items"
          :key="item.variant"
          :variant="item.variant"
          :title="item.title"
        >
          {{ item.body }}
        </Alert>
      </div>
    `,
  }),
};

export const Dismissible: Story = {
  name: 'Dismissible',
  parameters: {
    docs: {
      description: {
        story:
          'The `dismissible` prop renders a close button. Click it to emit the `dismiss` event (check the Actions panel).',
      },
    },
  },
  render: () => ({
    components: { Alert },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);">
        <Alert variant="warning" title="Saldo bajo" dismissible>
          Tu saldo actual es de $50.00 MXN. Recarga para seguir generando guías.
        </Alert>
        <Alert variant="error" title="Error de conexión" dismissible>
          No se pudo conectar con FedEx. Intenta de nuevo en unos minutos.
        </Alert>
      </div>
    `,
  }),
};

export const CustomIcon: Story = {
  name: 'Custom icon',
  parameters: {
    docs: {
      description: {
        story:
          'The `icon` prop overrides the default variant icon. Useful when the context demands a more specific glyph.',
      },
    },
  },
  render: () => ({
    components: { Alert },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);">
        <Alert variant="info" icon="Package" title="Envío en camino">
          Tu paquete salió de la bodega de origen.
        </Alert>
        <Alert variant="success" icon="CreditCard" title="Pago recibido">
          Se acreditaron $500.00 MXN a tu saldo.
        </Alert>
        <Alert variant="warning" icon="Clock" title="Tiempo limitado">
          La cotización expira en 10 minutos.
        </Alert>
      </div>
    `,
  }),
};

export const BodyOnly: Story = {
  name: 'Body only (no title)',
  parameters: {
    docs: {
      description: {
        story: 'Alerts without a title — just the slot body content with the variant icon.',
      },
    },
  },
  render: () => ({
    components: { Alert },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);">
        <Alert variant="info">
          Puedes cambiar tu método de pago en Configuración.
        </Alert>
        <Alert variant="success">
          Todos los envíos del día fueron procesados correctamente.
        </Alert>
      </div>
    `,
  }),
};
