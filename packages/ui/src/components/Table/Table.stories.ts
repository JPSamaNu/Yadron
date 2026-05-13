/**
 * Table Storybook stories (design §6.7, task 11.13).
 *
 * Five stories cover the public surface:
 *   1. `Default`   — basic table with controls for all props.
 *   2. `Striped`   — alternating row backgrounds.
 *   3. `Hoverable` — row highlight on pointer hover.
 *   4. `Compact`   — compact density with tighter padding.
 *   5. `WithFooter`— table with a footer row (totals).
 */

import type { Meta, StoryObj } from '@storybook/vue3';

import Table from './Table.vue';
import type { TableDensity } from './types.js';

interface TableArgs {
  density: TableDensity;
  striped: boolean;
  hoverable: boolean;
  caption?: string;
}

const DENSITIES: readonly TableDensity[] = ['compact', 'comfortable'] as const;

const meta: Meta<TableArgs> = {
  title: 'Components/Table',
  component: Table,
  parameters: {
    docs: {
      description: {
        component:
          'Semantic HTML table wrapper with responsive scroll, striped rows, hover highlight, and density options. Uses design tokens exclusively (design §6.7).',
      },
    },
  },
  argTypes: {
    density: {
      control: { type: 'inline-radio' },
      options: DENSITIES,
    },
    striped: { control: 'boolean' },
    hoverable: { control: 'boolean' },
    caption: { control: 'text' },
  },
  args: {
    density: 'comfortable',
    striped: false,
    hoverable: false,
  },
};

export default meta;

type Story = StoryObj<TableArgs>;

const SAMPLE_ROWS = [
  { id: 1, carrier: 'FedEx', service: 'Express', cost: '$245.00', transit: '1-2 días' },
  { id: 2, carrier: 'Estafeta', service: 'Terrestre', cost: '$120.50', transit: '3-5 días' },
  { id: 3, carrier: 'DHL', service: 'Standard', cost: '$189.00', transit: '2-3 días' },
  { id: 4, carrier: 'Redpack', service: 'Económico', cost: '$95.00', transit: '5-7 días' },
  { id: 5, carrier: 'UPS', service: 'Ground', cost: '$155.00', transit: '3-4 días' },
];

export const Default: Story = {
  render: (args) => ({
    components: { Table },
    setup() {
      return { args, rows: SAMPLE_ROWS };
    },
    template: `
      <Table
        :density="args.density"
        :striped="args.striped"
        :hoverable="args.hoverable"
        :caption="args.caption"
      >
        <template #header>
          <tr>
            <th scope="col">Paquetería</th>
            <th scope="col">Servicio</th>
            <th scope="col">Costo</th>
            <th scope="col">Tiempo de tránsito</th>
          </tr>
        </template>
        <tr v-for="row in rows" :key="row.id">
          <td>{{ row.carrier }}</td>
          <td>{{ row.service }}</td>
          <td>{{ row.cost }}</td>
          <td>{{ row.transit }}</td>
        </tr>
      </Table>
    `,
  }),
};

export const Striped: Story = {
  name: 'Striped',
  args: { striped: true },
  parameters: {
    docs: {
      description: {
        story: 'Alternating row backgrounds for improved readability on dense data.',
      },
    },
  },
  render: (args) => ({
    components: { Table },
    setup() {
      return { args, rows: SAMPLE_ROWS };
    },
    template: `
      <Table :striped="true" :density="args.density">
        <template #header>
          <tr>
            <th scope="col">Paquetería</th>
            <th scope="col">Servicio</th>
            <th scope="col">Costo</th>
            <th scope="col">Tiempo de tránsito</th>
          </tr>
        </template>
        <tr v-for="row in rows" :key="row.id">
          <td>{{ row.carrier }}</td>
          <td>{{ row.service }}</td>
          <td>{{ row.cost }}</td>
          <td>{{ row.transit }}</td>
        </tr>
      </Table>
    `,
  }),
};

export const Hoverable: Story = {
  name: 'Hoverable',
  args: { hoverable: true },
  parameters: {
    docs: {
      description: {
        story: 'Rows highlight on pointer hover for interactive tables.',
      },
    },
  },
  render: (args) => ({
    components: { Table },
    setup() {
      return { args, rows: SAMPLE_ROWS };
    },
    template: `
      <Table :hoverable="true" :density="args.density">
        <template #header>
          <tr>
            <th scope="col">Paquetería</th>
            <th scope="col">Servicio</th>
            <th scope="col">Costo</th>
            <th scope="col">Tiempo de tránsito</th>
          </tr>
        </template>
        <tr v-for="row in rows" :key="row.id">
          <td>{{ row.carrier }}</td>
          <td>{{ row.service }}</td>
          <td>{{ row.cost }}</td>
          <td>{{ row.transit }}</td>
        </tr>
      </Table>
    `,
  }),
};

export const Compact: Story = {
  name: 'Compact',
  args: { density: 'compact', striped: true, hoverable: true },
  parameters: {
    docs: {
      description: {
        story: 'Compact density with tighter padding — ideal for data-dense backoffice views.',
      },
    },
  },
  render: (args) => ({
    components: { Table },
    setup() {
      return { args, rows: SAMPLE_ROWS };
    },
    template: `
      <Table density="compact" :striped="true" :hoverable="true">
        <template #header>
          <tr>
            <th scope="col">Paquetería</th>
            <th scope="col">Servicio</th>
            <th scope="col">Costo</th>
            <th scope="col">Tiempo de tránsito</th>
          </tr>
        </template>
        <tr v-for="row in rows" :key="row.id">
          <td>{{ row.carrier }}</td>
          <td>{{ row.service }}</td>
          <td>{{ row.cost }}</td>
          <td>{{ row.transit }}</td>
        </tr>
      </Table>
    `,
  }),
};

export const WithFooter: Story = {
  name: 'With footer',
  args: { striped: true },
  parameters: {
    docs: {
      description: {
        story: 'Table with a footer row for totals or summary data.',
      },
    },
  },
  render: (args) => ({
    components: { Table },
    setup() {
      return { args, rows: SAMPLE_ROWS };
    },
    template: `
      <Table :striped="true" :density="args.density" caption="Cotización multi-paquetería">
        <template #header>
          <tr>
            <th scope="col">Paquetería</th>
            <th scope="col">Servicio</th>
            <th scope="col">Costo</th>
            <th scope="col">Tiempo de tránsito</th>
          </tr>
        </template>
        <tr v-for="row in rows" :key="row.id">
          <td>{{ row.carrier }}</td>
          <td>{{ row.service }}</td>
          <td>{{ row.cost }}</td>
          <td>{{ row.transit }}</td>
        </tr>
        <template #footer>
          <tr>
            <th scope="row" colspan="2">Promedio</th>
            <td>$160.90</td>
            <td>2-4 días</td>
          </tr>
        </template>
      </Table>
    `,
  }),
};
