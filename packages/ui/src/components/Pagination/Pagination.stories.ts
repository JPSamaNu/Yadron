/**
 * Pagination Storybook stories (design §6, task 11.24).
 *
 * Four stories cover the key states:
 *   1. `FewPages`   — small page count, no ellipsis.
 *   2. `ManyPages`  — large page count with ellipsis on both sides.
 *   3. `FirstPage`  — previous button disabled.
 *   4. `LastPage`   — next button disabled.
 */

import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';

import Pagination from './Pagination.vue';

interface PaginationArgs {
  totalPages: number;
  modelValue: number;
  siblingCount: number;
}

const meta: Meta<PaginationArgs> = {
  title: 'Components/Pagination',
  component: Pagination,
  parameters: {
    docs: {
      description: {
        component:
          'Page navigation with Previous/Next buttons, numbered pages, and ellipsis for truncated ranges. Uses `v-model` for the current page. Accessible via `aria-label="Pagination"` and `aria-current="page"` on the active button.',
      },
    },
  },
  argTypes: {
    totalPages: { control: { type: 'number', min: 1 } },
    modelValue: { control: { type: 'number', min: 1 } },
    siblingCount: { control: { type: 'number', min: 0, max: 3 } },
  },
  args: {
    totalPages: 10,
    modelValue: 5,
    siblingCount: 1,
  },
};

export default meta;

type Story = StoryObj<PaginationArgs>;

export const FewPages: Story = {
  name: 'Few pages (no ellipsis)',
  args: {
    totalPages: 5,
    modelValue: 3,
    siblingCount: 1,
  },
  render: (args) => ({
    components: { Pagination },
    setup() {
      const page = ref(args.modelValue);
      return { args, page };
    },
    template: `
      <Pagination
        v-model="page"
        :total-pages="args.totalPages"
        :sibling-count="args.siblingCount"
      />
      <p style="margin-top: var(--space-3); color: var(--color-text-secondary); font-size: var(--font-size-sm);">
        Current page: {{ page }}
      </p>
    `,
  }),
};

export const ManyPages: Story = {
  name: 'Many pages (with ellipsis)',
  args: {
    totalPages: 20,
    modelValue: 10,
    siblingCount: 1,
  },
  render: (args) => ({
    components: { Pagination },
    setup() {
      const page = ref(args.modelValue);
      return { args, page };
    },
    template: `
      <Pagination
        v-model="page"
        :total-pages="args.totalPages"
        :sibling-count="args.siblingCount"
      />
      <p style="margin-top: var(--space-3); color: var(--color-text-secondary); font-size: var(--font-size-sm);">
        Current page: {{ page }}
      </p>
    `,
  }),
};

export const FirstPage: Story = {
  name: 'First page (prev disabled)',
  args: {
    totalPages: 10,
    modelValue: 1,
    siblingCount: 1,
  },
  render: (args) => ({
    components: { Pagination },
    setup() {
      const page = ref(args.modelValue);
      return { args, page };
    },
    template: `
      <Pagination
        v-model="page"
        :total-pages="args.totalPages"
        :sibling-count="args.siblingCount"
      />
      <p style="margin-top: var(--space-3); color: var(--color-text-secondary); font-size: var(--font-size-sm);">
        Current page: {{ page }}
      </p>
    `,
  }),
};

export const LastPage: Story = {
  name: 'Last page (next disabled)',
  args: {
    totalPages: 10,
    modelValue: 10,
    siblingCount: 1,
  },
  render: (args) => ({
    components: { Pagination },
    setup() {
      const page = ref(args.modelValue);
      return { args, page };
    },
    template: `
      <Pagination
        v-model="page"
        :total-pages="args.totalPages"
        :sibling-count="args.siblingCount"
      />
      <p style="margin-top: var(--space-3); color: var(--color-text-secondary); font-size: var(--font-size-sm);">
        Current page: {{ page }}
      </p>
    `,
  }),
};
