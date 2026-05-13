/**
 * EmptyState Storybook stories (design §6.7, task 11.31 done-when).
 *
 * Covers the full surface of the component:
 *
 *   1. `Default`         — controls-driven single empty state for a11y review.
 *   2. `WithAction`      — includes a CTA button in the action slot.
 *   3. `CustomIcon`      — overriding the default Inbox icon.
 *   4. `DescriptionSlot` — rich content via the description slot.
 *   5. `SinGuias`        — the canonical "Sin guías" example (done-when).
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Button from '../Button/Button.vue';
import EmptyState from './EmptyState.vue';

interface EmptyStateArgs {
  icon: string;
  title: string;
  description: string | undefined;
}

const meta: Meta<EmptyStateArgs> = {
  title: 'Components/EmptyState',
  component: EmptyState,
  parameters: {
    docs: {
      description: {
        component:
          'Standardized "no data" placeholder. Every list screen MUST render an EmptyState when there is no data. No silent empty tables (design §6.7, requirements 31.1 and 39.2).',
      },
    },
  },
  argTypes: {
    icon: {
      control: 'text',
      description: 'Lucide icon name (PascalCase). Rendered large and muted.',
    },
    title: {
      control: 'text',
      description: 'Bold heading text describing the empty state.',
    },
    description: {
      control: 'text',
      description: 'Optional muted body text with additional context.',
    },
  },
  args: {
    icon: 'Inbox',
    title: 'Sin datos',
    description: 'No hay información disponible en este momento.',
  },
};

export default meta;

type Story = StoryObj<EmptyStateArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { EmptyState },
    setup() {
      return { args };
    },
    template: `
      <EmptyState
        :icon="args.icon"
        :title="args.title"
        :description="args.description"
      />
    `,
  }),
};

export const WithAction: Story = {
  name: 'With action button',
  parameters: {
    docs: {
      description: {
        story:
          'The `action` slot renders a CTA button below the description. Use it to guide the user toward the next step.',
      },
    },
  },
  render: () => ({
    components: { EmptyState, Button },
    template: `
      <EmptyState
        icon="Package"
        title="Sin guías"
        description="Aún no has generado ninguna guía de envío."
      >
        <template #action>
          <Button variant="primary">Crear primera guía</Button>
        </template>
      </EmptyState>
    `,
  }),
};

export const CustomIcon: Story = {
  name: 'Custom icon',
  parameters: {
    docs: {
      description: {
        story:
          'The `icon` prop accepts any Lucide PascalCase name. Use a contextually relevant icon for each screen.',
      },
    },
  },
  render: () => ({
    components: { EmptyState },
    setup() {
      const items = [
        { icon: 'Search', title: 'Sin resultados', description: 'Intenta con otros filtros.' },
        { icon: 'FileX', title: 'Sin facturas', description: 'No se han emitido CFDIs aún.' },
        { icon: 'Users', title: 'Sin sub-usuarios', description: 'Invita a tu equipo para comenzar.' },
      ];
      return { items };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-8);">
        <EmptyState
          v-for="item in items"
          :key="item.icon"
          :icon="item.icon"
          :title="item.title"
          :description="item.description"
        />
      </div>
    `,
  }),
};

export const DescriptionSlot: Story = {
  name: 'Description slot (rich content)',
  parameters: {
    docs: {
      description: {
        story:
          'The `description` slot allows rich content (links, emphasis) instead of a plain string prop.',
      },
    },
  },
  render: () => ({
    components: { EmptyState },
    template: `
      <EmptyState icon="CreditCard" title="Sin saldo">
        <template #description>
          Tu saldo es <strong>$0.00 MXN</strong>. Recarga para generar guías.
        </template>
      </EmptyState>
    `,
  }),
};

export const SinGuias: Story = {
  name: 'Sin guías (canonical)',
  parameters: {
    docs: {
      description: {
        story:
          'The canonical "Sin guías" example required by the task done-when signal. This is what users see on the shipments list when no labels have been purchased.',
      },
    },
  },
  render: () => ({
    components: { EmptyState, Button },
    template: `
      <EmptyState
        icon="Package"
        title="Sin guías"
        description="Aún no has generado ninguna guía de envío. Cotiza y compra tu primera guía para comenzar."
      >
        <template #action>
          <Button variant="primary">Cotizar envío</Button>
        </template>
      </EmptyState>
    `,
  }),
};
