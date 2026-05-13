/**
 * Chip Storybook stories (design §6.7, task 11.16).
 *
 * Covers the full surface of the component:
 *
 *   1. `Default`       — controls-driven single chip for a11y review.
 *   2. `Variants`      — filled vs outlined side-by-side.
 *   3. `Dismissible`   — chips with dismiss button.
 *   4. `Selectable`    — toggle chips with aria-pressed.
 *   5. `Disabled`      — disabled state across variants.
 *   6. `WithIcon`      — leading icon via the Icon wrapper.
 */

import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';

import Chip from './Chip.vue';

import type { ChipVariant } from './types';

interface ChipArgs {
  variant: ChipVariant;
  dismissible: boolean;
  selectable: boolean;
  selected: boolean;
  disabled: boolean;
  icon: string | undefined;
  label: string;
}

const meta: Meta<ChipArgs> = {
  title: 'Components/Chip',
  component: Chip,
  parameters: {
    docs: {
      description: {
        component:
          'Interactive filter/selection token. Used on the quoting screen for active filters and in the backoffice for multi-select filter strips. Supports dismiss and select interactions (design §6.7).',
      },
    },
  },
  argTypes: {
    variant: {
      control: { type: 'inline-radio' },
      options: ['filled', 'outlined'] as const,
      description: 'Visual treatment of the chip surface.',
    },
    dismissible: {
      control: 'boolean',
      description: 'Shows a dismiss (×) button.',
    },
    selectable: {
      control: 'boolean',
      description: 'Makes the chip a toggle.',
    },
    selected: {
      control: 'boolean',
      description: 'Current selected state.',
    },
    disabled: {
      control: 'boolean',
      description: 'Disables all interactions.',
    },
    icon: {
      control: 'text',
      description: 'Optional leading Lucide icon name.',
    },
    label: {
      control: 'text',
      description: 'Slot content.',
    },
  },
  args: {
    variant: 'filled',
    dismissible: false,
    selectable: false,
    selected: false,
    disabled: false,
    icon: undefined,
    label: 'FedEx Express',
  },
};

export default meta;

type Story = StoryObj<ChipArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Chip },
    setup() {
      return { args };
    },
    template: `
      <Chip
        :variant="args.variant"
        :dismissible="args.dismissible"
        :selectable="args.selectable"
        :selected="args.selected"
        :disabled="args.disabled"
        :icon="args.icon"
      >
        {{ args.label }}
      </Chip>
    `,
  }),
};

export const Variants: Story = {
  name: 'Variants',
  parameters: {
    docs: {
      description: {
        story: 'Filled (default) and outlined variants side-by-side.',
      },
    },
  },
  render: () => ({
    components: { Chip },
    template: `
      <div style="display:flex;gap:var(--space-3);align-items:center;">
        <Chip variant="filled">Filled</Chip>
        <Chip variant="outlined">Outlined</Chip>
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
          'Chips with a dismiss button. Clicking × emits the `dismiss` event. The dismiss button has an accessible label.',
      },
    },
  },
  render: () => ({
    components: { Chip },
    template: `
      <div style="display:flex;gap:var(--space-3);align-items:center;">
        <Chip variant="filled" dismissible>FedEx Express</Chip>
        <Chip variant="outlined" dismissible>Estafeta Día Siguiente</Chip>
      </div>
    `,
  }),
};

export const Selectable: Story = {
  name: 'Selectable',
  parameters: {
    docs: {
      description: {
        story:
          'Toggle chips with `aria-pressed`. Click to toggle selection state.',
      },
    },
  },
  render: () => ({
    components: { Chip },
    setup() {
      const selected1 = ref(false);
      const selected2 = ref(true);
      return { selected1, selected2 };
    },
    template: `
      <div style="display:flex;gap:var(--space-3);align-items:center;">
        <Chip
          variant="filled"
          selectable
          :selected="selected1"
          @select="selected1 = $event"
        >
          Nacional
        </Chip>
        <Chip
          variant="outlined"
          selectable
          :selected="selected2"
          @select="selected2 = $event"
        >
          Express
        </Chip>
      </div>
    `,
  }),
};

export const Disabled: Story = {
  name: 'Disabled',
  parameters: {
    docs: {
      description: {
        story: 'Disabled state across both variants. All interactions are blocked.',
      },
    },
  },
  render: () => ({
    components: { Chip },
    template: `
      <div style="display:flex;gap:var(--space-3);align-items:center;">
        <Chip variant="filled" disabled>Filled disabled</Chip>
        <Chip variant="outlined" disabled>Outlined disabled</Chip>
        <Chip variant="filled" dismissible disabled>Dismissible disabled</Chip>
        <Chip variant="filled" selectable selected disabled>Selected disabled</Chip>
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
          'Leading icon via the `icon` prop. Uses the Lucide icon set through the `Icon` wrapper.',
      },
    },
  },
  render: () => ({
    components: { Chip },
    template: `
      <div style="display:flex;gap:var(--space-3);align-items:center;">
        <Chip variant="filled" icon="Truck" dismissible>FedEx</Chip>
        <Chip variant="outlined" icon="Package" selectable>Paquete</Chip>
        <Chip variant="filled" icon="MapPin">Zona Norte</Chip>
      </div>
    `,
  }),
};
