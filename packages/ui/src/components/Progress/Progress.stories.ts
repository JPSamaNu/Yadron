/**
 * Progress Storybook stories (design §6.7, task 11.29).
 *
 * Covers the full surface of the component:
 *
 *   1. `Default`        — controls-driven single progress bar.
 *   2. `Determinate`    — fixed value examples at 0%, 25%, 50%, 75%, 100%.
 *   3. `Indeterminate`  — animated stripe (no value prop).
 *   4. `Variants`       — all four color variants side-by-side.
 *   5. `Sizes`          — sm, md, lg height comparison.
 *   6. `WithLabel`      — percentage text rendered alongside the bar.
 *
 * Task 11.29's "Done when" criterion: indeterminate animation disabled
 * under reduced-motion (verified via the `prefers-reduced-motion` media
 * query in the component's scoped styles).
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Progress from './Progress.vue';

import type { ProgressSize, ProgressVariant } from './types.js';

interface ProgressArgs {
  value: number | undefined;
  max: number;
  variant: ProgressVariant;
  size: ProgressSize;
  label: boolean;
}

const VARIANTS: readonly ProgressVariant[] = [
  'default',
  'success',
  'warning',
  'error',
] as const;

const SIZES: readonly ProgressSize[] = ['sm', 'md', 'lg'] as const;

const meta: Meta<ProgressArgs> = {
  title: 'Components/Progress',
  component: Progress,
  parameters: {
    docs: {
      description: {
        component:
          'Linear progress bar with determinate and indeterminate modes. Used for file upload, CFDI generation, and carrier fanout indicators. Respects prefers-reduced-motion (design §6.7, requirement 31.1).',
      },
    },
  },
  argTypes: {
    value: {
      control: { type: 'range', min: 0, max: 100, step: 1 },
      description:
        'Current progress (0–max). Set to undefined for indeterminate mode.',
    },
    max: {
      control: { type: 'number', min: 1 },
      description: 'Maximum value. Defaults to 100.',
    },
    variant: {
      control: { type: 'inline-radio' },
      options: VARIANTS,
      description: 'Semantic color variant for the fill.',
    },
    size: {
      control: { type: 'inline-radio' },
      options: SIZES,
      description: 'Height of the progress track.',
    },
    label: {
      control: 'boolean',
      description: 'Show percentage label next to the bar.',
    },
  },
  args: {
    value: 45,
    max: 100,
    variant: 'default',
    size: 'md',
    label: false,
  },
};

export default meta;

type Story = StoryObj<ProgressArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Progress },
    setup() {
      return { args };
    },
    template: `
      <div style="width:320px;">
        <Progress
          :value="args.value"
          :max="args.max"
          :variant="args.variant"
          :size="args.size"
          :label="args.label"
        />
      </div>
    `,
  }),
};

export const Determinate: Story = {
  name: 'Determinate',
  parameters: {
    docs: {
      description: {
        story: 'Fixed value examples showing fill at 0%, 25%, 50%, 75%, and 100%.',
      },
    },
  },
  render: () => ({
    components: { Progress },
    setup() {
      const values = [0, 25, 50, 75, 100];
      return { values };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);width:320px;">
        <Progress
          v-for="v in values"
          :key="v"
          :value="v"
          label
        />
      </div>
    `,
  }),
};

export const Indeterminate: Story = {
  name: 'Indeterminate',
  parameters: {
    docs: {
      description: {
        story:
          'No value prop → animated stripe. Animation is disabled under prefers-reduced-motion.',
      },
    },
  },
  render: () => ({
    components: { Progress },
    template: `
      <div style="width:320px;">
        <Progress />
      </div>
    `,
  }),
};

export const Variants: Story = {
  name: 'Variants',
  parameters: {
    docs: {
      description: {
        story: 'All four color variants at 60% fill.',
      },
    },
  },
  render: () => ({
    components: { Progress },
    setup() {
      return { variants: VARIANTS };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);width:320px;">
        <Progress
          v-for="v in variants"
          :key="v"
          :value="60"
          :variant="v"
          label
        />
      </div>
    `,
  }),
};

export const Sizes: Story = {
  name: 'Sizes',
  parameters: {
    docs: {
      description: {
        story: 'Height comparison: sm (4px), md (8px), lg (12px).',
      },
    },
  },
  render: () => ({
    components: { Progress },
    setup() {
      return { sizes: SIZES };
    },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);width:320px;">
        <Progress
          v-for="s in sizes"
          :key="s"
          :value="50"
          :size="s"
          label
        />
      </div>
    `,
  }),
};

export const WithLabel: Story = {
  name: 'With label',
  parameters: {
    docs: {
      description: {
        story:
          'The `label` prop renders a percentage text next to the bar. In indeterminate mode the label is omitted.',
      },
    },
  },
  render: () => ({
    components: { Progress },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-4);width:320px;">
        <Progress :value="33" label variant="default" />
        <Progress :value="66" label variant="success" />
        <Progress :value="90" label variant="warning" />
        <Progress label />
      </div>
    `,
  }),
};
