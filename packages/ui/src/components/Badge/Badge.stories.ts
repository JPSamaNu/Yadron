/**
 * Badge Storybook stories (design §6.7, task 11.15 done-when).
 *
 * Covers the full surface of the component:
 *
 *   1. `Default`       — controls-driven single badge for a11y review.
 *   2. `Variants`      — all six color roles rendered side-by-side so
 *                        design can sanity-check contrast across themes.
 *   3. `Sizes`         — `sm` vs `md` next to body text.
 *   4. `WithDot`       — the `dot` indicator across every variant.
 *   5. `WithIcon`      — the `icon` prop rendering a Lucide icon at left.
 *   6. `RoundedMd`     — softened rectangle shape used inside dense
 *                        tables or alongside square inputs.
 *
 * Task 11.15's "Done when" criterion is satisfied by the `Variants`
 * story alone; the others exist so dark-mode review (via the preview
 * theme toolbar) surfaces every pairing at a glance.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Badge from './Badge.vue';

import type { BadgeRounded, BadgeSize, BadgeVariant } from './types.js';

interface BadgeArgs {
  variant: BadgeVariant;
  size: BadgeSize;
  dot: boolean;
  rounded: BadgeRounded;
  icon: string | undefined;
  label: string;
}

const VARIANTS: readonly BadgeVariant[] = [
  'neutral',
  'primary',
  'success',
  'warning',
  'error',
  'info',
] as const;

const meta: Meta<BadgeArgs> = {
  title: 'Components/Badge',
  component: Badge,
  parameters: {
    docs: {
      description: {
        component:
          'Small status / label pill. Used for quote-winner chips ("Más económico", "Más rápido"), shipment status, and role tags. All colors resolve through alias tokens so dark mode works without per-component wiring (design §6.7, requirements 31.1 and 32.3).',
      },
    },
  },
  argTypes: {
    variant: {
      control: { type: 'inline-radio' },
      options: VARIANTS,
      description: 'Semantic color role.',
    },
    size: {
      control: { type: 'inline-radio' },
      options: ['sm', 'md'] as const,
      description: 'Density. `sm` for table rows, `md` (default) for standalone chips.',
    },
    dot: {
      control: 'boolean',
      description: 'Renders a small colored dot before the content.',
    },
    rounded: {
      control: { type: 'inline-radio' },
      options: ['md', 'full'] as const,
      description: 'Pill (`full`, default) or softened rectangle (`md`).',
    },
    icon: {
      control: 'text',
      description: 'Lucide icon name (PascalCase) rendered at the left position.',
    },
    label: {
      control: 'text',
      description: 'Slot content for the single-badge story.',
    },
  },
  args: {
    variant: 'neutral',
    size: 'md',
    dot: false,
    rounded: 'full',
    icon: undefined,
    label: 'En tránsito',
  },
};

export default meta;

type Story = StoryObj<BadgeArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Badge },
    setup() {
      return { args };
    },
    template: `
      <Badge
        :variant="args.variant"
        :size="args.size"
        :dot="args.dot"
        :rounded="args.rounded"
        :icon="args.icon"
      >
        {{ args.label }}
      </Badge>
    `,
  }),
};

export const Variants: Story = {
  name: 'Variants',
  parameters: {
    docs: {
      description: {
        story:
          'All six color roles at the default `md` size. Flip the preview theme toolbar to dark to verify contrast on the inverse surface.',
      },
    },
  },
  render: () => ({
    components: { Badge },
    setup() {
      return { variants: VARIANTS };
    },
    template: `
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;">
        <Badge
          v-for="v in variants"
          :key="v"
          :variant="v"
        >
          {{ v }}
        </Badge>
      </div>
    `,
  }),
};

export const Sizes: Story = {
  name: 'Sizes',
  render: () => ({
    components: { Badge },
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;font-family:var(--font-family-sans);">
        <Badge variant="success" size="sm">sm</Badge>
        <Badge variant="success" size="md">md</Badge>
      </div>
    `,
  }),
};

export const WithDot: Story = {
  name: 'With dot',
  parameters: {
    docs: {
      description: {
        story:
          'The `dot` prop prepends a 6px colored circle. It is purely decorative (aria-hidden) and inherits the badge foreground color, so it works across every variant automatically.',
      },
    },
  },
  render: () => ({
    components: { Badge },
    setup() {
      return { variants: VARIANTS };
    },
    template: `
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;">
        <Badge
          v-for="v in variants"
          :key="v"
          :variant="v"
          dot
        >
          {{ v }}
        </Badge>
      </div>
    `,
  }),
};

export const WithIcon: Story = {
  name: 'With icon',
  parameters: {
    docs: {
      description: {
        story:
          'The `icon` prop renders a Lucide icon at the left position via the `Icon` wrapper. Icon size matches badge density automatically.',
      },
    },
  },
  render: () => ({
    components: { Badge },
    template: `
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;">
        <Badge variant="success" icon="Check">Entregado</Badge>
        <Badge variant="error" icon="AlertCircle">Error</Badge>
        <Badge variant="info" icon="Package">En tránsito</Badge>
        <Badge variant="warning" icon="Clock">Pendiente</Badge>
        <Badge variant="primary" icon="Zap">Más rápido</Badge>
        <Badge variant="neutral" icon="Tag">Etiqueta</Badge>
      </div>
    `,
  }),
};

export const RoundedMd: Story = {
  name: 'Rounded md',
  parameters: {
    docs: {
      description: {
        story:
          'Softened rectangle shape for use inside dense tables or next to square inputs. Still a badge, not a button.',
      },
    },
  },
  render: () => ({
    components: { Badge },
    setup() {
      return { variants: VARIANTS };
    },
    template: `
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;">
        <Badge
          v-for="v in variants"
          :key="v"
          :variant="v"
          rounded="md"
        >
          {{ v }}
        </Badge>
      </div>
    `,
  }),
};
