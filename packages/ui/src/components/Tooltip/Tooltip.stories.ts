/**
 * Tooltip Storybook stories (design §6.7, task 11.25).
 *
 * Each story covers a distinct axis of the component API:
 *
 *   - `Default`       — basic tooltip on hover (top placement)
 *   - `Bottom`        — tooltip placed below the trigger
 *   - `Left`          — tooltip placed to the left
 *   - `Right`         — tooltip placed to the right
 *   - `WithDelay`     — custom delay duration
 *   - `LongContent`   — tooltip with longer text content
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Tooltip from './Tooltip.vue';

interface TooltipArgs {
  content?: string;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  delayDuration?: number;
  closeDelay?: number;
}

const meta: Meta<TooltipArgs> = {
  title: 'Components/Tooltip',
  component: Tooltip,
  parameters: {
    docs: {
      description: {
        component:
          'Short hint on hover/focus built on Reka-UI Tooltip primitives. 400ms open delay, 0ms close. Uses design tokens exclusively (design §6.7, requirement 31.1).',
      },
    },
  },
  argTypes: {
    content: { control: 'text' },
    placement: {
      control: 'select',
      options: ['top', 'bottom', 'left', 'right'],
    },
    delayDuration: { control: 'number' },
    closeDelay: { control: 'number' },
  },
  args: {
    content: 'Información adicional',
    placement: 'top',
    delayDuration: 400,
    closeDelay: 0,
  },
  decorators: [
    () => ({
      template: '<div style="display:flex;align-items:center;justify-content:center;min-height:200px;padding:4rem;"><story /></div>',
    }),
  ],
};

export default meta;

type Story = StoryObj<TooltipArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Tooltip },
    setup() {
      return { args };
    },
    template: `
      <Tooltip v-bind="args">
        <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
          Hover me
        </button>
      </Tooltip>
    `,
  }),
};

export const Bottom: Story = {
  name: 'Placement: bottom',
  args: {
    placement: 'bottom',
    content: 'Tooltip abajo',
  },
  render: (args) => ({
    components: { Tooltip },
    setup() {
      return { args };
    },
    template: `
      <Tooltip v-bind="args">
        <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
          Bottom tooltip
        </button>
      </Tooltip>
    `,
  }),
};

export const Left: Story = {
  name: 'Placement: left',
  args: {
    placement: 'left',
    content: 'Tooltip izquierda',
  },
  render: (args) => ({
    components: { Tooltip },
    setup() {
      return { args };
    },
    template: `
      <Tooltip v-bind="args">
        <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
          Left tooltip
        </button>
      </Tooltip>
    `,
  }),
};

export const Right: Story = {
  name: 'Placement: right',
  args: {
    placement: 'right',
    content: 'Tooltip derecha',
  },
  render: (args) => ({
    components: { Tooltip },
    setup() {
      return { args };
    },
    template: `
      <Tooltip v-bind="args">
        <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
          Right tooltip
        </button>
      </Tooltip>
    `,
  }),
};

export const WithDelay: Story = {
  name: 'Custom delay (800ms)',
  args: {
    delayDuration: 800,
    content: 'Aparece después de 800ms',
  },
  render: (args) => ({
    components: { Tooltip },
    setup() {
      return { args };
    },
    template: `
      <Tooltip v-bind="args">
        <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
          Slow tooltip (800ms)
        </button>
      </Tooltip>
    `,
  }),
};

export const LongContent: Story = {
  name: 'Long content',
  args: {
    content: 'Este tooltip tiene contenido más largo para demostrar el ancho máximo y el ajuste de texto automático.',
  },
  render: (args) => ({
    components: { Tooltip },
    setup() {
      return { args };
    },
    template: `
      <Tooltip v-bind="args">
        <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
          Long content tooltip
        </button>
      </Tooltip>
    `,
  }),
};
