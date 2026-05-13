/**
 * DataGrid Storybook stories (design §6.7, task 11.14).
 *
 * Stories cover:
 *   1. `Default`       — basic grid with column definitions.
 *   2. `Sortable`      — columns with sort indicators.
 *   3. `Selectable`    — multi-select with checkboxes.
 *   4. `Loading`       — skeleton loading state.
 *   5. `Empty`         — empty state with custom slot.
 *   6. `LargeDataset`  — 1000+ rows demonstrating virtualization.
 */

import { ref } from 'vue';
import type { Meta, StoryObj } from '@storybook/vue3';

import DataGrid from './DataGrid.vue';
import type { DataGridColumn, SelectionMode, SortState } from './types.js';

interface Row {
  id: string;
  carrier: string;
  service: string;
  cost: string;
  transit: string;
  status: string;
}

const SAMPLE_COLUMNS: DataGridColumn<Row>[] = [
  { key: 'id', header: 'ID', width: 80, sortable: true },
  { key: 'carrier', header: 'Paquetería', width: 150, sortable: true },
  { key: 'service', header: 'Servicio', width: 150 },
  { key: 'cost', header: 'Costo', width: 120, sortable: true, align: 'right' },
  { key: 'transit', header: 'Tránsito', width: 120, align: 'center' },
  { key: 'status', header: 'Estado', width: 120 },
];

const SAMPLE_ROWS: Row[] = [
  { id: '1', carrier: 'FedEx', service: 'Express', cost: '$245.00', transit: '1-2 días', status: 'Entregado' },
  { id: '2', carrier: 'Estafeta', service: 'Terrestre', cost: '$120.50', transit: '3-5 días', status: 'En tránsito' },
  { id: '3', carrier: 'DHL', service: 'Standard', cost: '$189.00', transit: '2-3 días', status: 'Entregado' },
  { id: '4', carrier: 'Redpack', service: 'Económico', cost: '$95.00', transit: '5-7 días', status: 'Pendiente' },
  { id: '5', carrier: 'UPS', service: 'Ground', cost: '$155.00', transit: '3-4 días', status: 'En tránsito' },
  { id: '6', carrier: 'FedEx', service: 'Economy', cost: '$175.00', transit: '3-5 días', status: 'Entregado' },
  { id: '7', carrier: 'DHL', service: 'Express', cost: '$310.00', transit: '1 día', status: 'Entregado' },
  { id: '8', carrier: 'Estafeta', service: 'Día siguiente', cost: '$280.00', transit: '1 día', status: 'Pendiente' },
];

function generateLargeDataset(count: number): Row[] {
  const carriers = ['FedEx', 'Estafeta', 'DHL', 'Redpack', 'UPS'];
  const services = ['Express', 'Terrestre', 'Standard', 'Económico', 'Ground'];
  const statuses = ['Entregado', 'En tránsito', 'Pendiente', 'Excepción'];

  return Array.from({ length: count }, (_, i) => ({
    id: String(i + 1),
    carrier: carriers[i % carriers.length]!,
    service: services[i % services.length]!,
    cost: `$${(Math.random() * 400 + 50).toFixed(2)}`,
    transit: `${Math.floor(Math.random() * 7) + 1} días`,
    status: statuses[i % statuses.length]!,
  }));
}

const meta: Meta = {
  title: 'Components/DataGrid',
  component: DataGrid,
  parameters: {
    docs: {
      description: {
        component:
          'Virtualized data grid for large datasets. Supports sorting, row selection, loading/empty states, and handles 10k+ rows via @tanstack/vue-virtual (design §6.7).',
      },
    },
  },
  argTypes: {
    selectionMode: {
      control: { type: 'inline-radio' },
      options: ['none', 'single', 'multi'] satisfies SelectionMode[],
    },
    loading: { control: 'boolean' },
    rowHeight: { control: { type: 'number', min: 30, max: 80 } },
    maxHeight: { control: { type: 'number', min: 200, max: 1000 } },
    stickyFirstColumn: { control: 'boolean' },
  },
};

export default meta;

type Story = StoryObj;

export const Default: Story = {
  name: 'Default',
  render: () => ({
    components: { DataGrid },
    setup() {
      return { columns: SAMPLE_COLUMNS, rows: SAMPLE_ROWS };
    },
    template: `
      <DataGrid
        :columns="columns"
        :rows="rows"
        row-key="id"
        aria-label="Envíos recientes"
      />
    `,
  }),
};

export const Sortable: Story = {
  name: 'Sortable',
  parameters: {
    docs: {
      description: {
        story: 'Click column headers to cycle through ascending → descending → none.',
      },
    },
  },
  render: () => ({
    components: { DataGrid },
    setup() {
      const sortState = ref<SortState>({ key: '', direction: null });
      function onSort(state: SortState) {
        sortState.value = state;
      }
      return { columns: SAMPLE_COLUMNS, rows: SAMPLE_ROWS, onSort, sortState };
    },
    template: `
      <div>
        <DataGrid
          :columns="columns"
          :rows="rows"
          row-key="id"
          aria-label="Envíos con ordenamiento"
          @sort="onSort"
        />
        <p style="margin-top: 1rem; font-size: 0.875rem; color: #666;">
          Sort state: {{ sortState.key ? sortState.key + ' ' + sortState.direction : 'none' }}
        </p>
      </div>
    `,
  }),
};

export const Selectable: Story = {
  name: 'Selectable (multi)',
  parameters: {
    docs: {
      description: {
        story: 'Multi-select mode with checkboxes. Use the header checkbox to select/deselect all.',
      },
    },
  },
  render: () => ({
    components: { DataGrid },
    setup() {
      const selectedKeys = ref(new Set<string>());
      function onSelect(keys: Set<string>) {
        selectedKeys.value = keys;
      }
      return { columns: SAMPLE_COLUMNS, rows: SAMPLE_ROWS, selectedKeys, onSelect };
    },
    template: `
      <div>
        <DataGrid
          :columns="columns"
          :rows="rows"
          row-key="id"
          selection-mode="multi"
          :selected-keys="selectedKeys"
          aria-label="Envíos seleccionables"
          @update:selected-keys="onSelect"
        />
        <p style="margin-top: 1rem; font-size: 0.875rem; color: #666;">
          Selected: {{ [...selectedKeys].join(', ') || 'none' }}
        </p>
      </div>
    `,
  }),
};

export const Loading: Story = {
  name: 'Loading',
  parameters: {
    docs: {
      description: {
        story: 'Skeleton loading state shown while data is being fetched.',
      },
    },
  },
  render: () => ({
    components: { DataGrid },
    setup() {
      return { columns: SAMPLE_COLUMNS };
    },
    template: `
      <DataGrid
        :columns="columns"
        :rows="[]"
        row-key="id"
        :loading="true"
        :skeleton-rows="8"
        aria-label="Cargando datos"
      />
    `,
  }),
};

export const Empty: Story = {
  name: 'Empty',
  parameters: {
    docs: {
      description: {
        story: 'Empty state with custom slot content when no rows are available.',
      },
    },
  },
  render: () => ({
    components: { DataGrid },
    setup() {
      return { columns: SAMPLE_COLUMNS };
    },
    template: `
      <DataGrid
        :columns="columns"
        :rows="[]"
        row-key="id"
        aria-label="Sin datos"
      >
        <template #empty>
          <div style="text-align: center; padding: 2rem;">
            <p style="font-size: 1.25rem; margin: 0 0 0.5rem;">📦</p>
            <p style="margin: 0; font-weight: 500;">No hay envíos</p>
            <p style="margin: 0.25rem 0 0; color: #666; font-size: 0.875rem;">
              Crea tu primera guía para comenzar
            </p>
          </div>
        </template>
      </DataGrid>
    `,
  }),
};

export const LargeDataset: Story = {
  name: 'Large Dataset (1000+ rows)',
  parameters: {
    docs: {
      description: {
        story: 'Demonstrates virtualization with 2000 rows. Only visible rows are rendered in the DOM.',
      },
    },
  },
  render: () => ({
    components: { DataGrid },
    setup() {
      const largeRows = generateLargeDataset(2000);
      const selectedKeys = ref(new Set<string>());
      function onSelect(keys: Set<string>) {
        selectedKeys.value = keys;
      }
      return { columns: SAMPLE_COLUMNS, rows: largeRows, selectedKeys, onSelect };
    },
    template: `
      <DataGrid
        :columns="columns"
        :rows="rows"
        row-key="id"
        selection-mode="multi"
        :selected-keys="selectedKeys"
        :max-height="500"
        aria-label="Dataset grande (2000 filas)"
        @update:selected-keys="onSelect"
      />
    `,
  }),
};
