/**
 * Icon Storybook stories (design §6.6, task 11.5 done-when).
 *
 * Two stories:
 *   1. `Default` — single icon with controls for `name`, `size`, `label`,
 *      used to sanity-check a name typeahead during implementation.
 *   2. `CuratedGrid` — a curated set of ~12 icons relevant to the Yadron
 *      product (shipping, carriers, tracking, account, CTAs). This is
 *      the surface the task's "Done when" criterion checks.
 *
 * We intentionally do NOT render every Lucide icon (5k+) here — a
 * curated grid keeps the page focused on what product code actually
 * uses and avoids a slow Chromatic snapshot.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Icon from './Icon.vue';
import { ICON_SIZE_PX, type IconSize } from './sizes.js';

/** Controls surface for Storybook — mirrors the `Icon` props exactly. */
interface IconArgs {
  name: string;
  size: IconSize;
  label?: string;
}

/**
 * Curated set of icons anchored on the core product surfaces:
 *   - shipping & logistics: Package, Truck, MapPin
 *   - account & platform:  User, Settings, Bell
 *   - interaction / CTAs:   Search, Plus, Check, X, ArrowRight
 *   - status feedback:      AlertCircle
 *
 * Ordering follows the rough UX priority in which the icons appear
 * across the MVP screens (design §6.7, §8).
 */
const CURATED_ICONS = [
  'Package',
  'Truck',
  'MapPin',
  'User',
  'Settings',
  'Bell',
  'Search',
  'Plus',
  'Check',
  'X',
  'ArrowRight',
  'AlertCircle',
] as const;

const meta: Meta<IconArgs> = {
  title: 'Components/Icon',
  component: Icon,
  parameters: {
    docs: {
      description: {
        component:
          'Wrapper over `lucide-vue-next`. Features MUST import `Icon` from `@yadron/ui` instead of importing Lucide directly (design §6.6, requirement 31.5).',
      },
    },
  },
  argTypes: {
    name: {
      control: 'text',
      description:
        'PascalCase Lucide icon name. Unknown names render nothing and warn in dev.',
    },
    size: {
      control: { type: 'inline-radio' },
      options: ['sm', 'md', 'lg'] as const,
      description: 'Semantic size — sm=16px, md=20px, lg=24px.',
    },
    label: {
      control: 'text',
      description:
        'Accessible label. Omit for purely decorative icons (will be aria-hidden).',
    },
  },
  args: {
    name: 'Package',
    size: 'md',
  },
};

export default meta;

type Story = StoryObj<IconArgs>;

export const Default: Story = {};

export const Sizes: Story = {
  name: 'Sizes',
  render: (args) => ({
    components: { Icon },
    setup() {
      return { args, sizes: ['sm', 'md', 'lg'] as const, ICON_SIZE_PX };
    },
    template: `
      <div style="display:flex;gap:var(--space-6);align-items:flex-end;">
        <div v-for="s in sizes" :key="s" style="display:flex;flex-direction:column;align-items:center;gap:var(--space-2);">
          <Icon :name="args.name" :size="s" />
          <code style="font-size:var(--font-size-sm);color:var(--color-text-muted);">
            {{ s }} · {{ ICON_SIZE_PX[s] }}px
          </code>
        </div>
      </div>
    `,
  }),
};

export const CuratedGrid: Story = {
  name: 'Curated grid',
  parameters: {
    docs: {
      description: {
        story:
          'The icons product code should reach for first. If you need one that is not listed here, add it to the curated set so design review stays tractable.',
      },
    },
  },
  args: {
    size: 'md',
  },
  render: (args) => ({
    components: { Icon },
    setup() {
      return { args, icons: CURATED_ICONS };
    },
    template: `
      <div
        style="
          display:grid;
          grid-template-columns:repeat(auto-fill,minmax(7rem,1fr));
          gap:var(--space-3);
          font-family:var(--font-family-sans);
        "
      >
        <div
          v-for="icon in icons"
          :key="icon"
          style="
            display:flex;
            flex-direction:column;
            align-items:center;
            gap:var(--space-2);
            padding:var(--space-3);
            border:1px solid var(--color-border-subtle);
            border-radius:var(--radius-md);
            background:var(--color-surface-base);
          "
        >
          <Icon :name="icon" :size="args.size" :label="icon" />
          <code style="font-size:var(--font-size-sm);color:var(--color-text-muted);">
            {{ icon }}
          </code>
        </div>
      </div>
    `,
  }),
};
