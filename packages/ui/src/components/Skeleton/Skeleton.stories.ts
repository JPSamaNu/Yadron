/**
 * Skeleton Storybook stories (design §6.7, task 11.28 done-when).
 *
 * Covers:
 *   1. `Default`       — controls-driven single skeleton for review.
 *   2. `TextLines`     — multiple text-shaped skeletons simulating a paragraph.
 *   3. `CircleAvatar`  — circle skeleton used as an avatar placeholder.
 *   4. `CardSkeleton`  — composite card layout with mixed shapes.
 *   5. `FormSkeleton`  — form-like layout with label + input placeholders.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Skeleton from './Skeleton.vue';

import type { SkeletonShape } from './types.js';

interface SkeletonArgs {
  shape: SkeletonShape;
  width: string | undefined;
  height: string | undefined;
}

const meta: Meta<SkeletonArgs> = {
  title: 'Components/Skeleton',
  component: Skeleton,
  parameters: {
    docs: {
      description: {
        component:
          'Loading placeholder component. Renders a pulsing shape to indicate content is loading. Respects prefers-reduced-motion by disabling the animation. Purely decorative (aria-hidden). Design §6.7, requirement 31.1.',
      },
    },
  },
  argTypes: {
    shape: {
      control: { type: 'inline-radio' },
      options: ['text', 'circle', 'rounded'] as const,
      description: 'Shape of the placeholder.',
    },
    width: {
      control: 'text',
      description: 'CSS width value.',
    },
    height: {
      control: 'text',
      description: 'CSS height value.',
    },
  },
  args: {
    shape: 'text',
    width: undefined,
    height: undefined,
  },
};

export default meta;

type Story = StoryObj<SkeletonArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Skeleton },
    setup() {
      return { args };
    },
    template: `
      <Skeleton
        :shape="args.shape"
        :width="args.width"
        :height="args.height"
      />
    `,
  }),
};

export const TextLines: Story = {
  name: 'Text lines',
  parameters: {
    docs: {
      description: {
        story:
          'Multiple text-shaped skeletons simulating a paragraph. The last line is shorter to mimic natural text flow.',
      },
    },
  },
  render: () => ({
    components: { Skeleton },
    template: `
      <div style="display:flex;flex-direction:column;gap:var(--space-2);max-width:24rem;">
        <Skeleton shape="text" />
        <Skeleton shape="text" />
        <Skeleton shape="text" width="75%" />
      </div>
    `,
  }),
};

export const CircleAvatar: Story = {
  name: 'Circle avatar',
  parameters: {
    docs: {
      description: {
        story:
          'Circle skeleton used as an avatar placeholder. Default size is 2.5rem; custom sizes via width/height props.',
      },
    },
  },
  render: () => ({
    components: { Skeleton },
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;">
        <Skeleton shape="circle" />
        <Skeleton shape="circle" width="3rem" height="3rem" />
        <Skeleton shape="circle" width="4rem" height="4rem" />
      </div>
    `,
  }),
};

export const CardSkeleton: Story = {
  name: 'Card skeleton',
  parameters: {
    docs: {
      description: {
        story:
          'Composite card layout combining a rounded image placeholder, circle avatar, and text lines.',
      },
    },
  },
  render: () => ({
    components: { Skeleton },
    template: `
      <div style="max-width:20rem;padding:var(--space-4);border:1px solid var(--color-border-subtle);border-radius:var(--radius-lg);display:flex;flex-direction:column;gap:var(--space-3);">
        <Skeleton shape="rounded" height="8rem" />
        <div style="display:flex;gap:var(--space-3);align-items:center;">
          <Skeleton shape="circle" width="2rem" height="2rem" />
          <Skeleton shape="text" width="60%" />
        </div>
        <Skeleton shape="text" />
        <Skeleton shape="text" width="80%" />
      </div>
    `,
  }),
};

export const FormSkeleton: Story = {
  name: 'Form skeleton',
  parameters: {
    docs: {
      description: {
        story:
          'Form-like layout with label and input placeholders. Demonstrates using custom heights for input fields.',
      },
    },
  },
  render: () => ({
    components: { Skeleton },
    template: `
      <div style="max-width:24rem;display:flex;flex-direction:column;gap:var(--space-4);">
        <div style="display:flex;flex-direction:column;gap:var(--space-1);">
          <Skeleton shape="text" width="30%" height="0.75rem" />
          <Skeleton shape="rounded" height="2.5rem" />
        </div>
        <div style="display:flex;flex-direction:column;gap:var(--space-1);">
          <Skeleton shape="text" width="40%" height="0.75rem" />
          <Skeleton shape="rounded" height="2.5rem" />
        </div>
        <div style="display:flex;flex-direction:column;gap:var(--space-1);">
          <Skeleton shape="text" width="25%" height="0.75rem" />
          <Skeleton shape="rounded" height="5rem" />
        </div>
        <Skeleton shape="rounded" width="6rem" height="2.25rem" />
      </div>
    `,
  }),
};
