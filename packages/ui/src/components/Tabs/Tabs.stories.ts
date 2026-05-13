/**
 * Tabs Storybook stories (design §6.7, task 11.22 done-when).
 *
 * Each story covers a distinct axis of the component API:
 *
 *   - `Underline`     — default page-level tabs with bottom border indicator
 *   - `Pill`          — inline filter style with rounded background
 *   - `DisabledTabs`  — individual tabs disabled (visible but non-interactive)
 *   - `ManyTabs`      — overflow scenario with many tab items
 *   - `WithBadges`    — tabs with badge counts
 */

import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';

import Tabs from './Tabs.vue';
import type { TabItem, TabsVariant } from './types.js';

const sampleItems: TabItem[] = [
  { value: 'envios', label: 'Envíos' },
  { value: 'rastreo', label: 'Rastreo' },
  { value: 'facturas', label: 'Facturas' },
  { value: 'reportes', label: 'Reportes' },
];

interface TabsArgs {
  items: TabItem[];
  modelValue?: string;
  defaultValue?: string;
  variant: TabsVariant;
}

const meta: Meta<TabsArgs> = {
  title: 'Components/Tabs',
  component: Tabs,
  parameters: {
    docs: {
      description: {
        component:
          'Accessible tab navigation built on Reka-UI Tabs primitive. Supports underline (page tabs) and pill (inline filter) styles. Keyboard navigation via ArrowLeft/ArrowRight (design §6.7, requirement 26.6).',
      },
    },
  },
  argTypes: {
    variant: {
      control: { type: 'inline-radio' },
      options: ['underline', 'pill'] as const,
    },
  },
  args: {
    items: sampleItems,
    variant: 'underline',
  },
  render: (args) => ({
    components: { Tabs },
    setup() {
      const value = ref(args.modelValue ?? args.items[0]?.value);
      return { args, value };
    },
    template: `
      <div style="max-width: 40rem;">
        <Tabs v-bind="args" v-model="value">
          <template #envios>
            <p>Contenido de Envíos — lista de guías recientes.</p>
          </template>
          <template #rastreo>
            <p>Contenido de Rastreo — estado de paquetes en tránsito.</p>
          </template>
          <template #facturas>
            <p>Contenido de Facturas — historial de CFDI emitidos.</p>
          </template>
          <template #reportes>
            <p>Contenido de Reportes — métricas y exportaciones.</p>
          </template>
        </Tabs>
        <p style="margin-top:var(--space-2);font-size:var(--font-size-sm);color:var(--color-text-muted);">
          Active: {{ value }}
        </p>
      </div>
    `,
  }),
};

export default meta;

type Story = StoryObj<TabsArgs>;

export const Underline: Story = {
  args: {
    variant: 'underline',
  },
};

export const Pill: Story = {
  args: {
    variant: 'pill',
  },
};

export const DisabledTabs: Story = {
  name: 'Disabled tabs',
  args: {
    items: [
      { value: 'envios', label: 'Envíos' },
      { value: 'rastreo', label: 'Rastreo', disabled: true },
      { value: 'facturas', label: 'Facturas' },
      { value: 'reportes', label: 'Reportes', disabled: true },
    ],
    variant: 'underline',
  },
};

export const ManyTabs: Story = {
  name: 'Many tabs',
  args: {
    items: Array.from({ length: 12 }, (_, i) => ({
      value: `tab-${i + 1}`,
      label: `Pestaña ${i + 1}`,
    })),
    variant: 'underline',
  },
  render: (args) => ({
    components: { Tabs },
    setup() {
      const value = ref(args.items[0]?.value);
      return { args, value };
    },
    template: `
      <div style="max-width: 50rem; overflow-x: auto;">
        <Tabs v-bind="args" v-model="value">
          <template v-for="item in args.items" :key="item.value" #[item.value]>
            <p>Contenido de {{ item.label }}</p>
          </template>
        </Tabs>
      </div>
    `,
  }),
};

export const WithBadges: Story = {
  name: 'With badges',
  args: {
    items: [
      { value: 'todos', label: 'Todos', badge: '128' },
      { value: 'transito', label: 'En tránsito', badge: '14' },
      { value: 'entregados', label: 'Entregados', badge: '98' },
      { value: 'excepciones', label: 'Excepciones', badge: '3' },
    ],
    variant: 'pill',
  },
  render: (args) => ({
    components: { Tabs },
    setup() {
      const value = ref(args.items[0]?.value);
      return { args, value };
    },
    template: `
      <div style="max-width: 40rem;">
        <Tabs v-bind="args" v-model="value">
          <template #todos><p>Mostrando todos los envíos.</p></template>
          <template #transito><p>Envíos actualmente en tránsito.</p></template>
          <template #entregados><p>Envíos entregados exitosamente.</p></template>
          <template #excepciones><p>Envíos con excepciones o problemas.</p></template>
        </Tabs>
      </div>
    `,
  }),
};
