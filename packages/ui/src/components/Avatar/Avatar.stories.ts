/**
 * Avatar Storybook stories (design §6.7, task 11.30).
 *
 * Covers:
 *   1. `Default`      — controls-driven single avatar.
 *   2. `WithImage`    — avatar rendering an image.
 *   3. `WithInitials` — fallback initials from name prop.
 *   4. `Sizes`        — all four sizes side-by-side.
 *   5. `WithStatus`   — status indicator dot variants.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Avatar from './Avatar.vue';

import type { AvatarSize, AvatarStatus } from './types.js';

interface AvatarArgs {
  src: string | undefined;
  name: string | undefined;
  alt: string | undefined;
  size: AvatarSize;
  status: AvatarStatus | undefined;
}

const SIZES: readonly AvatarSize[] = ['sm', 'md', 'lg', 'xl'] as const;
const STATUSES: readonly AvatarStatus[] = ['online', 'offline', 'busy'] as const;

const meta: Meta<AvatarArgs> = {
  title: 'Components/Avatar',
  component: Avatar,
  parameters: {
    docs: {
      description: {
        component:
          'User avatar with image or initials fallback and optional status indicator dot. Used in the app header and account switcher (design §6.7, requirement 31.1).',
      },
    },
  },
  argTypes: {
    src: {
      control: 'text',
      description: 'Image source URL.',
    },
    name: {
      control: 'text',
      description: 'User display name for initials fallback.',
    },
    alt: {
      control: 'text',
      description: 'Alt text for the image.',
    },
    size: {
      control: { type: 'inline-radio' },
      options: SIZES,
      description: 'Physical size: sm (24px), md (32px), lg (40px), xl (48px).',
    },
    status: {
      control: { type: 'inline-radio' },
      options: [undefined, ...STATUSES],
      description: 'Optional status indicator dot.',
    },
  },
  args: {
    src: undefined,
    name: 'Carlos Mendoza',
    alt: undefined,
    size: 'md',
    status: undefined,
  },
};

export default meta;

type Story = StoryObj<AvatarArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Avatar },
    setup() {
      return { args };
    },
    template: `
      <Avatar
        :src="args.src"
        :name="args.name"
        :alt="args.alt"
        :size="args.size"
        :status="args.status"
      />
    `,
  }),
};

export const WithImage: Story = {
  name: 'With image',
  parameters: {
    docs: {
      description: {
        story: 'Avatar rendering a user photo. Falls back to initials if the image fails to load.',
      },
    },
  },
  render: () => ({
    components: { Avatar },
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;">
        <Avatar
          src="https://i.pravatar.cc/96?u=carlos"
          name="Carlos Mendoza"
          size="sm"
        />
        <Avatar
          src="https://i.pravatar.cc/96?u=carlos"
          name="Carlos Mendoza"
          size="md"
        />
        <Avatar
          src="https://i.pravatar.cc/96?u=carlos"
          name="Carlos Mendoza"
          size="lg"
        />
        <Avatar
          src="https://i.pravatar.cc/96?u=carlos"
          name="Carlos Mendoza"
          size="xl"
        />
      </div>
    `,
  }),
};

export const WithInitials: Story = {
  name: 'With initials',
  parameters: {
    docs: {
      description: {
        story: 'Fallback initials derived from the name prop (first letter of first + last word).',
      },
    },
  },
  render: () => ({
    components: { Avatar },
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;">
        <Avatar name="Carlos Mendoza" size="sm" />
        <Avatar name="Ana García López" size="md" />
        <Avatar name="Roberto" size="lg" />
        <Avatar name="María Fernanda Ruiz" size="xl" />
      </div>
    `,
  }),
};

export const Sizes: Story = {
  name: 'Sizes',
  parameters: {
    docs: {
      description: {
        story: 'All four sizes: sm (24px), md (32px), lg (40px), xl (48px).',
      },
    },
  },
  render: () => ({
    components: { Avatar },
    setup() {
      return { sizes: SIZES };
    },
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;">
        <Avatar
          v-for="s in sizes"
          :key="s"
          :size="s"
          name="Carlos Mendoza"
        />
      </div>
    `,
  }),
};

export const WithStatus: Story = {
  name: 'With status',
  parameters: {
    docs: {
      description: {
        story: 'Status indicator dot at the bottom-right corner: online (green), offline (gray), busy (red).',
      },
    },
  },
  render: () => ({
    components: { Avatar },
    setup() {
      return { statuses: STATUSES };
    },
    template: `
      <div style="display:flex;gap:var(--space-4);align-items:center;">
        <Avatar
          v-for="st in statuses"
          :key="st"
          :status="st"
          name="Carlos Mendoza"
          size="lg"
        />
      </div>
    `,
  }),
};
