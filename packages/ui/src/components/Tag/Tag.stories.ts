/**
 * Tag Storybook stories (design §6.7, task 11.17).
 *
 * Covers the full surface of the component:
 *
 *   1. `Default`       — controls-driven single tag for a11y review.
 *   2. `Variants`      — all color variants rendered side-by-side.
 *   3. `Sizes`         — `sm` vs `md` comparison.
 *   4. `Removable`     — tags with the remove button across variants.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Tag from './Tag.vue';
import type { TagSize, TagVariant } from './types';

interface TagArgs {
  variant: TagVariant;
  size: TagSize;
  removable: boolean;
  label: string;
}

const VARIANTS: readonly TagVariant[] = [
  'default',
  'primary',
  'success',
  'warning',
  'error',
] as const;

const meta: Meta<TagArgs> = {
  title: 'Components/Tag',
  component: Tag,
  parameters: {
    docs: {
      description: {
        component:
          'Non-interactive label/tag for categorization. Uses radius-sm for a softer rectangular shape. Supports an optional remove action with accessible close button (design §6.7, requirement 31.1).',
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
      description: 'Density. `sm` for dense contexts, `md` (default) for standalone use.',
    },
    removable: {
      control: 'boolean',
      description: 'Shows a close button that emits the `remove` event.',
    },
    label: {
      control: 'text',
      description: 'Slot content for the single-tag story.',
    },
  },
  args: {
    variant: 'default',
    size: 'md',
    removable: false,
    label: 'Categoría',
  },
};

export default meta;

type Story = StoryObj<TagArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Tag },
    setup() {
      return { args };
    },
    template: `
      <Tag
        :variant="args.variant"
        :size="args.size"
        :removable="args.removable"
      >
        {{ args.label }}
      </Tag>
    `,
  }),
};

export const Variants: Story = {
  name: 'Variants',
  parameters: {
    docs: {
      description: {
        story:
          'All five color variants at the default `md` size. Flip the preview theme toolbar to dark to verify contrast.',
      },
    },
  },
  render: () => ({
    components: { Tag },
    setup() {
      return { variants: VARIANTS };
    },
    template: `
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;">
        <Tag
          v-for="v in variants"
          :key="v"
          :variant="v"
        >
          {{ v }}
        </Tag>
      </div>
    `,
  }),
};

export const Sizes: Story = {
  name: 'Sizes',
  render: () => ({
    components: { Tag },
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;font-family:var(--font-family-sans);">
        <Tag variant="primary" size="sm">sm</Tag>
        <Tag variant="primary" size="md">md</Tag>
      </div>
    `,
  }),
};

export const Removable: Story = {
  name: 'Removable',
  parameters: {
    docs: {
      description: {
        story:
          'Tags with the `removable` prop show a close button (×) with an accessible aria-label. The button emits the `remove` event on click.',
      },
    },
  },
  render: () => ({
    components: { Tag },
    setup() {
      return { variants: VARIANTS };
    },
    template: `
      <div style="display:flex;flex-wrap:wrap;gap:var(--space-3);align-items:center;">
        <Tag
          v-for="v in variants"
          :key="v"
          :variant="v"
          removable
        >
          {{ v }}
        </Tag>
      </div>
    `,
  }),
};
