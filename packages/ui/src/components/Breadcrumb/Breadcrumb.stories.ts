/**
 * Breadcrumb Storybook stories (design §6.7, task 11.23).
 *
 * Covers the component surface:
 *
 *   1. `Default`          — basic 3-level breadcrumb with controls.
 *   2. `ManyLevels`       — deep account hierarchy (6 levels).
 *   3. `CustomSeparator`  — using a different Lucide icon as separator.
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Breadcrumb from './Breadcrumb.vue';
import type { BreadcrumbItem } from './types.js';

interface BreadcrumbArgs {
  items: BreadcrumbItem[];
  separator: string;
}

const meta: Meta<BreadcrumbArgs> = {
  title: 'Components/Breadcrumb',
  component: Breadcrumb,
  parameters: {
    docs: {
      description: {
        component:
          'Navigation breadcrumb trail for hierarchy location. Used for account tree navigation ("MiCuenta > SubCuenta A > SubCuenta B") and multi-level page hierarchies. Renders a `<nav>` with `aria-label="Breadcrumb"` and marks the current item with `aria-current="page"` (design §6.7).',
      },
    },
  },
  argTypes: {
    separator: {
      control: 'text',
      description: 'Lucide icon name (PascalCase) used as separator. Defaults to `ChevronRight`.',
    },
  },
  args: {
    separator: 'ChevronRight',
  },
};

export default meta;

type Story = StoryObj<BreadcrumbArgs>;

export const Default: Story = {
  name: 'Default',
  args: {
    items: [
      { label: 'Inicio', href: '/' },
      { label: 'Envíos', href: '/envios' },
      { label: 'Detalle #1234' },
    ],
  },
  render: (args) => ({
    components: { Breadcrumb },
    setup() {
      return { args };
    },
    template: `<Breadcrumb :items="args.items" :separator="args.separator" />`,
  }),
};

export const ManyLevels: Story = {
  name: 'Many levels',
  parameters: {
    docs: {
      description: {
        story:
          'Deep account hierarchy with 6 levels, simulating the account tree navigation pattern described in design §6.7.',
      },
    },
  },
  args: {
    items: [
      { label: 'MiCuenta', href: '/cuentas/root' },
      { label: 'Región Norte', href: '/cuentas/norte' },
      { label: 'Sucursal Monterrey', href: '/cuentas/mty' },
      { label: 'Almacén Central', href: '/cuentas/almacen' },
      { label: 'Equipo Logística', href: '/cuentas/logistica' },
      { label: 'Operador Juan' },
    ],
  },
  render: (args) => ({
    components: { Breadcrumb },
    setup() {
      return { args };
    },
    template: `<Breadcrumb :items="args.items" :separator="args.separator" />`,
  }),
};

export const CustomSeparator: Story = {
  name: 'Custom separator',
  parameters: {
    docs: {
      description: {
        story:
          'Using `Slash` as separator instead of the default `ChevronRight`. Any Lucide icon name works.',
      },
    },
  },
  args: {
    items: [
      { label: 'Dashboard', href: '/dashboard' },
      { label: 'Reportes', href: '/reportes' },
      { label: 'Mensual' },
    ],
    separator: 'Slash',
  },
  render: (args) => ({
    components: { Breadcrumb },
    setup() {
      return { args };
    },
    template: `<Breadcrumb :items="args.items" :separator="args.separator" />`,
  }),
};
