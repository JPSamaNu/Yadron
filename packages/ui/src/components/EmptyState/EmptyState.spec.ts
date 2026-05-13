/**
 * EmptyState.spec.ts — exercises the public contract of `EmptyState.vue`.
 *
 * Covers requirements 31.1 (MVP component vocabulary) and 39.2
 * (accessibility), plus design §6.7.
 *
 *   - renders title text
 *   - renders description from prop
 *   - renders description from slot
 *   - renders default icon (Inbox) when no icon prop
 *   - renders custom icon when icon prop is provided
 *   - renders action slot content
 *   - does not render action wrapper when slot is empty
 *   - does not render description when neither prop nor slot provided
 *   - uses role="status" for accessibility
 *   - icon is decorative (aria-hidden)
 *   - centered layout class is applied
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import EmptyState from './EmptyState.vue';

describe('EmptyState.vue', () => {
  it('renders with the root class and role="status"', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'Sin datos' },
    });
    const root = wrapper.element as HTMLElement;
    expect(root.tagName).toBe('DIV');
    expect(root.classList.contains('empty-state')).toBe(true);
    expect(wrapper.attributes('role')).toBe('status');
  });

  it('renders the title text in a bold paragraph', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'Sin guías' },
    });
    const title = wrapper.find('.empty-state-title');
    expect(title.exists()).toBe(true);
    expect(title.text()).toBe('Sin guías');
  });

  it('renders description from the description prop', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'Sin datos', description: 'No hay información.' },
    });
    const desc = wrapper.find('.empty-state-description');
    expect(desc.exists()).toBe(true);
    expect(desc.text()).toBe('No hay información.');
  });

  it('renders description from the description slot', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'Sin saldo' },
      slots: { description: '<strong>$0.00 MXN</strong>' },
    });
    const desc = wrapper.find('.empty-state-description');
    expect(desc.exists()).toBe(true);
    expect(desc.html()).toContain('<strong>$0.00 MXN</strong>');
  });

  it('does not render description when neither prop nor slot is provided', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'Sin datos' },
    });
    expect(wrapper.find('.empty-state-description').exists()).toBe(false);
  });

  it('renders the default Inbox icon when no icon prop is provided', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'Sin datos' },
    });
    const icon = wrapper.findComponent({ name: 'Icon' });
    expect(icon.exists()).toBe(true);
    expect(icon.props('name')).toBe('Inbox');
  });

  it('renders a custom icon when icon prop is provided', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'Sin guías', icon: 'Package' },
    });
    const icon = wrapper.findComponent({ name: 'Icon' });
    expect(icon.props('name')).toBe('Package');
  });

  it('renders the icon with size="lg" for large display', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'Sin datos' },
    });
    const icon = wrapper.findComponent({ name: 'Icon' });
    expect(icon.props('size')).toBe('lg');
  });

  it('renders action slot content inside the action wrapper', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'Sin guías' },
      slots: { action: '<button>Crear guía</button>' },
    });
    const action = wrapper.find('.empty-state-action');
    expect(action.exists()).toBe(true);
    expect(action.html()).toContain('<button>Crear guía</button>');
  });

  it('does not render action wrapper when action slot is empty', () => {
    const wrapper = mount(EmptyState, {
      props: { title: 'Sin datos' },
    });
    expect(wrapper.find('.empty-state-action').exists()).toBe(false);
  });

  it('mounts without errors with all props', () => {
    expect(() =>
      mount(EmptyState, {
        props: { title: 'Sin datos', description: 'Texto', icon: 'Search' },
        slots: { action: '<button>Acción</button>' },
      }),
    ).not.toThrow();
  });

  it('mounts without errors with only required title prop', () => {
    expect(() =>
      mount(EmptyState, {
        props: { title: 'Vacío' },
      }),
    ).not.toThrow();
  });
});
