/**
 * Modal Storybook stories (design §6.7, task 11.20 done-when).
 *
 * Each story covers a distinct axis of the component API:
 *
 *   - `Default`          — basic modal with title and body content
 *   - `WithFooter`       — modal with action buttons in the footer
 *   - `Unclosable`       — cannot be dismissed via ESC or backdrop click
 *   - `ScrollableContent` — long body content with overflow scrolling
 *   - `WithDescription`  — title + description text
 */

import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';

import Modal from './Modal.vue';

interface ModalArgs {
  open?: boolean;
  title?: string;
  description?: string;
  unclosable?: boolean;
}

const meta: Meta<ModalArgs> = {
  title: 'Components/Modal',
  component: Modal,
  parameters: {
    docs: {
      description: {
        component:
          'Accessible blocking dialog built on Reka-UI Dialog primitives. Provides focus trap, ESC/backdrop dismissal (configurable), and portal rendering. Max width 560px, centered. Uses design tokens exclusively (design §6.7, requirement 26.6).',
      },
    },
  },
  argTypes: {
    open: { control: 'boolean' },
    title: { control: 'text' },
    description: { control: 'text' },
    unclosable: { control: 'boolean' },
  },
  args: {
    title: 'Confirmar envío',
    unclosable: false,
  },
};

export default meta;

type Story = StoryObj<ModalArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Modal },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div>
        <button @click="open = true">Abrir modal</button>
        <Modal v-bind="args" v-model:open="open">
          <p>¿Estás seguro de que deseas confirmar este envío? Esta acción no se puede deshacer.</p>
        </Modal>
      </div>
    `,
  }),
};

export const WithFooter: Story = {
  name: 'With footer actions',
  render: (args) => ({
    components: { Modal },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div>
        <button @click="open = true">Abrir modal</button>
        <Modal v-bind="args" v-model:open="open" title="Eliminar guía">
          <p>¿Estás seguro de que deseas cancelar esta guía? El saldo será reembolsado.</p>
          <template #footer>
            <button @click="open = false" style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
              Cancelar
            </button>
            <button @click="open = false" style="padding:0.5rem 1rem;border:none;border-radius:6px;background:#dc2626;color:white;cursor:pointer;">
              Eliminar
            </button>
          </template>
        </Modal>
      </div>
    `,
  }),
};

export const Unclosable: Story = {
  render: (args) => ({
    components: { Modal },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div>
        <button @click="open = true">Abrir modal (unclosable)</button>
        <Modal v-bind="args" v-model:open="open" title="Procesando pago" :unclosable="true">
          <p>Tu pago está siendo procesado. Por favor espera…</p>
          <template #footer>
            <button @click="open = false" style="padding:0.5rem 1rem;border:none;border-radius:6px;background:#2563eb;color:white;cursor:pointer;">
              Forzar cierre (demo)
            </button>
          </template>
        </Modal>
      </div>
    `,
  }),
};

export const ScrollableContent: Story = {
  name: 'Scrollable content',
  render: (args) => ({
    components: { Modal },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div>
        <button @click="open = true">Abrir modal con contenido largo</button>
        <Modal v-bind="args" v-model:open="open" title="Términos y condiciones">
          <div>
            <p v-for="i in 20" :key="i" style="margin-bottom:1rem;">
              Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor
              incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud
              exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.
            </p>
          </div>
          <template #footer>
            <button @click="open = false" style="padding:0.5rem 1rem;border:none;border-radius:6px;background:#2563eb;color:white;cursor:pointer;">
              Aceptar
            </button>
          </template>
        </Modal>
      </div>
    `,
  }),
};

export const WithDescription: Story = {
  name: 'With description',
  render: (args) => ({
    components: { Modal },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div>
        <button @click="open = true">Abrir modal</button>
        <Modal
          v-bind="args"
          v-model:open="open"
          title="Recargar saldo"
          description="Agrega fondos a tu cuenta para comprar guías."
        >
          <p>Selecciona un monto o ingresa uno personalizado.</p>
        </Modal>
      </div>
    `,
  }),
};
