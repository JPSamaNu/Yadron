/**
 * Button Storybook stories (design §6.7, task 11.7).
 *
 * Eight stories cover the full public surface:
 *   1. `Default`      — every prop exposed as a Storybook control.
 *   2. `Variants`     — all six variants side by side on one row.
 *   3. `Sizes`        — `sm | md | lg` side by side.
 *   4. `WithIcons`    — both icon slots occupied.
 *   5. `Loading`      — spinner in place of the left icon; width stable.
 *   6. `Disabled`     — disabled state across variants.
 *   7. `AsLink`       — rendered as `<a>` with `role="button"`.
 *   8. `DangerAlias`  — `danger` variant maps to destructive styling.
 *
 * Each story is keyboard-navigable and is expected to pass the
 * `@storybook/addon-a11y` (axe-core) checks configured in
 * `.storybook/preview.ts`.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Button from './Button.vue';
import type { ButtonAs, ButtonSize, ButtonType, ButtonVariant } from './types.js';

interface ButtonArgs {
  label: string;
  variant: ButtonVariant;
  size: ButtonSize;
  loading: boolean;
  disabled: boolean;
  iconLeft?: string;
  iconRight?: string;
  type: ButtonType;
  as: ButtonAs;
  href?: string;
  target?: string;
  rel?: string;
}

const VARIANTS: readonly ButtonVariant[] = [
  'primary',
  'secondary',
  'tertiary',
  'ghost',
  'destructive',
  'danger',
] as const;

const SIZES: readonly ButtonSize[] = ['sm', 'md', 'lg'] as const;

const meta: Meta<ButtonArgs> = {
  title: 'Components/Button',
  component: Button,
  parameters: {
    docs: {
      description: {
        component:
          'Primary action affordance. Variants, sizes, loading and icon slots per design §6.7. Native `<button>` semantics (req 26.2) with an `outline`-based focus ring (req 26.4). Supports `as="a"` for link rendering.',
      },
    },
  },
  argTypes: {
    label: {
      control: 'text',
      description: 'Rendered inside the default slot as the button label.',
    },
    variant: {
      control: { type: 'inline-radio' },
      options: VARIANTS,
    },
    size: {
      control: { type: 'inline-radio' },
      options: SIZES,
    },
    loading: { control: 'boolean' },
    disabled: { control: 'boolean' },
    iconLeft: {
      control: 'text',
      description: 'PascalCase Lucide icon name (e.g. `Plus`, `Truck`).',
    },
    iconRight: {
      control: 'text',
      description: 'PascalCase Lucide icon name (e.g. `ArrowRight`).',
    },
    type: {
      control: { type: 'inline-radio' },
      options: ['button', 'submit', 'reset'] as const,
    },
    as: {
      control: { type: 'inline-radio' },
      options: ['button', 'a'] as const,
      description: 'Render as `<button>` or `<a>` (link styled as button).',
    },
    href: {
      control: 'text',
      description: 'URL for link buttons (`as="a"`).',
      if: { arg: 'as', eq: 'a' },
    },
    target: {
      control: 'text',
      description: 'Link target (`as="a"`).',
      if: { arg: 'as', eq: 'a' },
    },
    rel: {
      control: 'text',
      description: 'Link rel attribute (`as="a"`).',
      if: { arg: 'as', eq: 'a' },
    },
  },
  args: {
    label: 'Contratar guía',
    variant: 'primary',
    size: 'md',
    loading: false,
    disabled: false,
    type: 'button',
    as: 'button',
  },
};

export default meta;

type Story = StoryObj<ButtonArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Button },
    setup() {
      return { args };
    },
    template: `
      <Button
        :variant="args.variant"
        :size="args.size"
        :loading="args.loading"
        :disabled="args.disabled"
        :icon-left="args.iconLeft"
        :icon-right="args.iconRight"
        :type="args.type"
        :as="args.as"
        :href="args.href"
        :target="args.target"
        :rel="args.rel"
      >
        {{ args.label }}
      </Button>
    `,
  }),
};

export const Variants: Story = {
  name: 'Variants',
  parameters: {
    docs: {
      description: {
        story:
          'All six variants rendered side by side. `danger` is an alias for `destructive`. Exactly one `primary` should appear per real screen (design §6.1).',
      },
    },
  },
  render: (args) => ({
    components: { Button },
    setup() {
      return { args, variants: VARIANTS };
    },
    template: `
      <div style="display:flex;gap:var(--space-3);flex-wrap:wrap;align-items:center;">
        <Button
          v-for="v in variants"
          :key="v"
          :variant="v"
          :size="args.size"
        >
          {{ v }}
        </Button>
      </div>
    `,
  }),
};

export const Sizes: Story = {
  name: 'Sizes',
  render: (args) => ({
    components: { Button },
    setup() {
      return { args, sizes: SIZES };
    },
    template: `
      <div style="display:flex;gap:var(--space-3);align-items:center;">
        <Button
          v-for="s in sizes"
          :key="s"
          :variant="args.variant"
          :size="s"
        >
          Size {{ s }}
        </Button>
      </div>
    `,
  }),
};

export const WithIcons: Story = {
  name: 'With icons',
  args: {
    iconLeft: 'Plus',
    iconRight: 'ArrowRight',
    label: 'Nueva guía',
  },
  render: (args) => ({
    components: { Button },
    setup() {
      return { args };
    },
    template: `
      <div style="display:flex;gap:var(--space-3);align-items:center;">
        <Button :variant="args.variant" :size="args.size" :icon-left="args.iconLeft">
          Con icono izq.
        </Button>
        <Button :variant="args.variant" :size="args.size" :icon-right="args.iconRight">
          Con icono der.
        </Button>
        <Button
          :variant="args.variant"
          :size="args.size"
          :icon-left="args.iconLeft"
          :icon-right="args.iconRight"
        >
          {{ args.label }}
        </Button>
      </div>
    `,
  }),
};

export const Loading: Story = {
  name: 'Loading',
  args: {
    loading: true,
    iconLeft: 'Plus',
    label: 'Procesando',
  },
  parameters: {
    docs: {
      description: {
        story:
          'The spinner replaces the left icon so button width stays stable across the transition (design §6.7). `aria-busy="true"` is exposed and the button is non-interactive.',
      },
    },
  },
  render: (args) => ({
    components: { Button },
    setup() {
      return { args, variants: VARIANTS };
    },
    template: `
      <div style="display:flex;gap:var(--space-3);flex-wrap:wrap;align-items:center;">
        <Button
          v-for="v in variants"
          :key="v"
          :variant="v"
          :size="args.size"
          :icon-left="args.iconLeft"
          :loading="args.loading"
        >
          {{ args.label }}
        </Button>
      </div>
    `,
  }),
};

export const Disabled: Story = {
  name: 'Disabled',
  args: {
    disabled: true,
    label: 'No disponible',
  },
  render: (args) => ({
    components: { Button },
    setup() {
      return { args, variants: VARIANTS };
    },
    template: `
      <div style="display:flex;gap:var(--space-3);flex-wrap:wrap;align-items:center;">
        <Button
          v-for="v in variants"
          :key="v"
          :variant="v"
          :size="args.size"
          :disabled="args.disabled"
        >
          {{ args.label }}
        </Button>
      </div>
    `,
  }),
};

export const AsLink: Story = {
  name: 'As link',
  args: {
    as: 'a',
    href: 'https://yadron.mx',
    target: '_blank',
    rel: 'noopener noreferrer',
    label: 'Ir a Yadron',
    iconRight: 'ExternalLink',
  },
  parameters: {
    docs: {
      description: {
        story:
          'Renders as an `<a>` element with `role="button"`. Useful for navigation links that should look like buttons. When disabled, `href` is removed and `aria-disabled="true"` is set.',
      },
    },
  },
  render: (args) => ({
    components: { Button },
    setup() {
      return { args };
    },
    template: `
      <div style="display:flex;gap:var(--space-3);align-items:center;">
        <Button
          as="a"
          :href="args.href"
          :target="args.target"
          :rel="args.rel"
          :variant="args.variant"
          :size="args.size"
          :icon-right="args.iconRight"
        >
          {{ args.label }}
        </Button>
        <Button
          as="a"
          :href="args.href"
          :variant="'secondary'"
          :size="args.size"
          :disabled="true"
        >
          Disabled link
        </Button>
      </div>
    `,
  }),
};

export const DangerAlias: Story = {
  name: 'Danger (alias)',
  parameters: {
    docs: {
      description: {
        story:
          '`danger` is an alias for `destructive`. Both produce the same visual treatment — red background with white text.',
      },
    },
  },
  render: (args) => ({
    components: { Button },
    setup() {
      return { args };
    },
    template: `
      <div style="display:flex;gap:var(--space-3);align-items:center;">
        <Button variant="destructive" :size="args.size">
          destructive
        </Button>
        <Button variant="danger" :size="args.size">
          danger
        </Button>
      </div>
    `,
  }),
};
