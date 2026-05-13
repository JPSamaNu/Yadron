/**
 * Popover Storybook stories (design §6.7, task 11.26 done-when).
 *
 * Each story covers a distinct axis of the component API:
 *
 *   - `Default`           — basic popover with bottom placement
 *   - `PlacementTop`      — popover opens above the trigger
 *   - `PlacementLeft`     — popover opens to the left
 *   - `PlacementRight`    — popover opens to the right
 *   - `WithFormContent`   — popover containing a form
 *   - `NoCloseOnOutside`  — popover stays open on outside click
 */

import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';

import Popover from './Popover.vue';

interface PopoverArgs {
  open?: boolean;
  placement?: 'top' | 'bottom' | 'left' | 'right';
  closeOnOutsideClick?: boolean;
}

const meta: Meta<PopoverArgs> = {
  title: 'Components/Popover',
  component: Popover,
  parameters: {
    docs: {
      description: {
        component:
          'Accessible floating content panel built on Reka-UI Popover primitives. Provides focus trap, ESC/outside-click dismissal (configurable), portal rendering, and configurable placement. Uses design tokens exclusively (design §6.7, requirement 26.6).',
      },
    },
  },
  argTypes: {
    open: { control: 'boolean' },
    placement: {
      control: 'select',
      options: ['top', 'bottom', 'left', 'right'],
    },
    closeOnOutsideClick: { control: 'boolean' },
  },
  args: {
    placement: 'bottom',
    closeOnOutsideClick: true,
  },
};

export default meta;

type Story = StoryObj<PopoverArgs>;

export const Default: Story = {
  render: (args) => ({
    components: { Popover },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div style="display:flex;align-items:center;justify-content:center;min-height:200px;">
        <Popover v-bind="args" v-model:open="open">
          <template #trigger>
            <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
              Abrir popover
            </button>
          </template>
          <p style="margin:0;">Contenido del popover. Puede incluir cualquier elemento.</p>
        </Popover>
      </div>
    `,
  }),
};

export const PlacementTop: Story = {
  name: 'Placement: top',
  render: (args) => ({
    components: { Popover },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div style="display:flex;align-items:center;justify-content:center;min-height:300px;padding-top:200px;">
        <Popover v-bind="args" v-model:open="open" placement="top">
          <template #trigger>
            <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
              Abrir arriba
            </button>
          </template>
          <p style="margin:0;">Este popover aparece arriba del trigger.</p>
        </Popover>
      </div>
    `,
  }),
};

export const PlacementLeft: Story = {
  name: 'Placement: left',
  render: (args) => ({
    components: { Popover },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div style="display:flex;align-items:center;justify-content:center;min-height:200px;padding-left:250px;">
        <Popover v-bind="args" v-model:open="open" placement="left">
          <template #trigger>
            <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
              Abrir a la izquierda
            </button>
          </template>
          <p style="margin:0;">Este popover aparece a la izquierda.</p>
        </Popover>
      </div>
    `,
  }),
};

export const PlacementRight: Story = {
  name: 'Placement: right',
  render: (args) => ({
    components: { Popover },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div style="display:flex;align-items:center;justify-content:center;min-height:200px;">
        <Popover v-bind="args" v-model:open="open" placement="right">
          <template #trigger>
            <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
              Abrir a la derecha
            </button>
          </template>
          <p style="margin:0;">Este popover aparece a la derecha.</p>
        </Popover>
      </div>
    `,
  }),
};

export const WithFormContent: Story = {
  name: 'With form content',
  render: (args) => ({
    components: { Popover },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div style="display:flex;align-items:center;justify-content:center;min-height:200px;">
        <Popover v-bind="args" v-model:open="open">
          <template #trigger>
            <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
              Editar nombre
            </button>
          </template>
          <form @submit.prevent style="display:flex;flex-direction:column;gap:0.75rem;">
            <label style="font-size:13px;font-weight:500;">
              Nombre
              <input type="text" placeholder="Ingresa tu nombre" style="display:block;width:100%;margin-top:4px;padding:0.375rem 0.5rem;border:1px solid #ccc;border-radius:4px;" />
            </label>
            <button type="submit" style="padding:0.375rem 0.75rem;border:none;border-radius:4px;background:#F25A1C;color:white;cursor:pointer;align-self:flex-end;">
              Guardar
            </button>
          </form>
        </Popover>
      </div>
    `,
  }),
};

export const NoCloseOnOutside: Story = {
  name: 'No close on outside click',
  render: (args) => ({
    components: { Popover },
    setup() {
      const open = ref(false);
      return { args, open };
    },
    template: `
      <div style="display:flex;align-items:center;justify-content:center;min-height:200px;">
        <Popover v-bind="args" v-model:open="open" :close-on-outside-click="false">
          <template #trigger>
            <button style="padding:0.5rem 1rem;border:1px solid #ccc;border-radius:6px;background:white;cursor:pointer;">
              Abrir (no cierra al hacer clic fuera)
            </button>
          </template>
          <p style="margin:0;">Este popover solo se cierra con ESC o el trigger.</p>
        </Popover>
      </div>
    `,
  }),
};
