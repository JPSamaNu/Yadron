/**
 * Card Storybook stories (design §6.7, task 11.27 done-when).
 *
 * Covers the full surface of the component:
 *
 *   1. `Default`         — controls-driven single card for a11y review.
 *   2. `WithHeaderFooter`— header + body + footer slots populated.
 *   3. `NoBorder`        — flat card without border.
 *   4. `WithShadow`      — shadow sm and md side-by-side.
 *   5. `PaddingVariants` — all four padding options rendered together.
 *
 * Task 11.27's "Done when" criterion is satisfied by the
 * `PaddingVariants` story showing all padding options at a glance.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Card from './Card.vue';

import type { CardPadding, CardShadow } from './types.js';

interface CardArgs {
  padding: CardPadding;
  border: boolean;
  shadow: CardShadow;
}

const PADDINGS: readonly CardPadding[] = ['none', 'sm', 'md', 'lg'] as const;
const SHADOWS: readonly CardShadow[] = ['none', 'sm', 'md'] as const;

const meta: Meta<CardArgs> = {
  title: 'Components/Card',
  component: Card,
  parameters: {
    docs: {
      description: {
        component:
          'Container surface component with optional header/footer slots, configurable padding, border, and shadow. Uses design tokens exclusively (design §6.7, requirement 31.1).',
      },
    },
  },
  argTypes: {
    padding: {
      control: { type: 'inline-radio' },
      options: PADDINGS,
      description: 'Internal padding scale for header, body, and footer.',
    },
    border: {
      control: 'boolean',
      description: 'Whether the card renders a visible border.',
    },
    shadow: {
      control: { type: 'inline-radio' },
      options: SHADOWS,
      description: 'Shadow elevation level.',
    },
  },
  args: {
    padding: 'md',
    border: true,
    shadow: 'none',
  },
};

export default meta;

type Story = StoryObj<CardArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Card },
    setup() {
      return { args };
    },
    template: `
      <Card
        :padding="args.padding"
        :border="args.border"
        :shadow="args.shadow"
      >
        <p style="margin:0;font-family:var(--font-family-sans);color:var(--color-text);">
          Contenido del card. Usa tokens de diseño exclusivamente.
        </p>
      </Card>
    `,
  }),
};

export const WithHeaderFooter: Story = {
  name: 'With header & footer',
  parameters: {
    docs: {
      description: {
        story:
          'Header and footer slots populated. Each section is separated by a subtle border and shares the same padding scale.',
      },
    },
  },
  render: () => ({
    components: { Card },
    template: `
      <Card padding="md" :border="true">
        <template #header>
          <span style="font-family:var(--font-family-sans);font-weight:var(--font-weight-semibold);color:var(--color-text);">
            Título del card
          </span>
        </template>
        <p style="margin:0;font-family:var(--font-family-sans);color:var(--color-text);">
          Cuerpo del card con contenido principal.
        </p>
        <template #footer>
          <span style="font-family:var(--font-family-sans);font-size:var(--font-size-sm);color:var(--color-text-muted);">
            Pie de card — acciones secundarias
          </span>
        </template>
      </Card>
    `,
  }),
};

export const NoBorder: Story = {
  name: 'No border',
  parameters: {
    docs: {
      description: {
        story: 'Card without border for use on colored or muted backgrounds where the border would be redundant.',
      },
    },
  },
  render: () => ({
    components: { Card },
    template: `
      <div style="padding:var(--space-4);background:var(--color-bg-muted);border-radius:var(--radius-lg);">
        <Card :border="false" padding="md">
          <p style="margin:0;font-family:var(--font-family-sans);color:var(--color-text);">
            Card sin borde sobre fondo muted.
          </p>
        </Card>
      </div>
    `,
  }),
};

export const WithShadow: Story = {
  name: 'With shadow',
  parameters: {
    docs: {
      description: {
        story: 'Shadow `sm` and `md` side-by-side. Shadows are subtle per design §6.1 — no heavy elevation.',
      },
    },
  },
  render: () => ({
    components: { Card },
    template: `
      <div style="display:flex;gap:var(--space-6);flex-wrap:wrap;">
        <Card shadow="sm" :border="false" padding="md" style="flex:1;min-width:200px;">
          <p style="margin:0;font-family:var(--font-family-sans);color:var(--color-text);">
            shadow="sm"
          </p>
        </Card>
        <Card shadow="md" :border="false" padding="md" style="flex:1;min-width:200px;">
          <p style="margin:0;font-family:var(--font-family-sans);color:var(--color-text);">
            shadow="md"
          </p>
        </Card>
      </div>
    `,
  }),
};

export const PaddingVariants: Story = {
  name: 'Padding variants',
  parameters: {
    docs: {
      description: {
        story: 'All four padding options rendered together so the spacing scale is visible at a glance.',
      },
    },
  },
  render: () => ({
    components: { Card },
    setup() {
      return { paddings: PADDINGS };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);">
        <Card
          v-for="p in paddings"
          :key="p"
          :padding="p"
          :border="true"
        >
          <p style="margin:0;font-family:var(--font-family-sans);color:var(--color-text);">
            padding="{{ p }}"
          </p>
        </Card>
      </div>
    `,
  }),
};
