/**
 * Drawer Storybook stories (design §6.7, task 11.21 done-when).
 *
 * Each story covers a distinct axis of the component API:
 *
 *   - `Default`       — basic drawer with title and body content
 *   - `WithFooter`    — drawer with sticky footer actions
 *   - `Wide`          — custom width (600px)
 *   - `NonClosable`   — closable=false, no close button, ESC/backdrop disabled
 */

import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';

import Drawer from './Drawer.vue';

interface DrawerArgs {
  open: boolean;
  title?: string;
  width?: string;
  closable?: boolean;
  closeOnBackdrop?: boolean;
}

const meta: Meta<DrawerArgs> = {
  title: 'Components/Drawer',
  component: Drawer,
  parameters: {
    docs: {
      description: {
        component:
          'Right-side slide-over panel built on Reka-UI Dialog primitive. Supports focus trap, ESC close, backdrop click, and configurable width (design §6.7, requirement 31.1).',
      },
    },
  },
  argTypes: {
    closable: { control: 'boolean' },
    closeOnBackdrop: { control: 'boolean' },
    width: { control: 'text' },
    title: { control: 'text' },
  },
  args: {
    open: false,
    title: 'Detalle de envío',
    width: '400px',
    closable: true,
    closeOnBackdrop: true,
  },
};

export default meta;

type Story = StoryObj<DrawerArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Drawer },
    setup() {
      const open = ref(args.open);
      return { args, open };
    },
    template: `
      <div>
        <button @click="open = true" style="padding: 8px 16px; cursor: pointer;">
          Abrir Drawer
        </button>
        <Drawer v-bind="args" v-model:open="open">
          <p>Contenido del drawer. Aquí se muestra el detalle del envío, información del usuario, o cualquier formulario contextual.</p>
          <p>El panel se desliza desde la derecha y no bloquea completamente el flujo.</p>
        </Drawer>
      </div>
    `,
  }),
};

export const WithFooter: Story = {
  name: 'With footer',
  render: (args) => ({
    components: { Drawer },
    setup() {
      const open = ref(args.open);
      return { args, open };
    },
    template: `
      <div>
        <button @click="open = true" style="padding: 8px 16px; cursor: pointer;">
          Abrir con footer
        </button>
        <Drawer v-bind="args" v-model:open="open" title="Editar dirección">
          <p>Formulario de edición de dirección de envío.</p>
          <p>El footer se mantiene fijo en la parte inferior del drawer.</p>
          <template #footer>
            <div style="display: flex; gap: 8px; justify-content: flex-end;">
              <button @click="open = false" style="padding: 8px 16px; cursor: pointer;">
                Cancelar
              </button>
              <button style="padding: 8px 16px; cursor: pointer; background: var(--color-action-primary-bg, #2563eb); color: white; border: none; border-radius: 4px;">
                Guardar
              </button>
            </div>
          </template>
        </Drawer>
      </div>
    `,
  }),
};

export const Wide: Story = {
  name: 'Wide drawer',
  args: {
    width: '600px',
    title: 'Historial de envíos',
  },
  render: (args) => ({
    components: { Drawer },
    setup() {
      const open = ref(args.open);
      return { args, open };
    },
    template: `
      <div>
        <button @click="open = true" style="padding: 8px 16px; cursor: pointer;">
          Abrir drawer ancho
        </button>
        <Drawer v-bind="args" v-model:open="open">
          <p>Este drawer usa un ancho personalizado de 600px para mostrar contenido más amplio como tablas o grids.</p>
        </Drawer>
      </div>
    `,
  }),
};

export const NonClosable: Story = {
  name: 'Non-closable',
  args: {
    closable: false,
    title: 'Proceso en curso',
  },
  render: (args) => ({
    components: { Drawer },
    setup() {
      const open = ref(args.open);
      return { args, open };
    },
    template: `
      <div>
        <button @click="open = true" style="padding: 8px 16px; cursor: pointer;">
          Abrir (no se puede cerrar)
        </button>
        <Drawer v-bind="args" v-model:open="open">
          <p>Este drawer no se puede cerrar con ESC ni haciendo clic en el backdrop.</p>
          <p>Solo se cierra programáticamente.</p>
          <button @click="open = false" style="margin-top: 16px; padding: 8px 16px; cursor: pointer;">
            Cerrar programáticamente
          </button>
        </Drawer>
      </div>
    `,
  }),
};
