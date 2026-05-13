/**
 * Alert.spec.ts — exercises the public contract of `Alert.vue`.
 *
 * Covers requirements 31.1 (MVP component vocabulary) and 39.2
 * (accessibility roles), plus design §6.7.
 *
 *   - default slot renders body content
 *   - `variant` applies the correct modifier class
 *   - `title` renders a bold heading paragraph
 *   - `dismissible` renders a close button that emits `dismiss`
 *   - `icon` overrides the default variant icon
 *   - ARIA roles: `alert` for error/warning, `status` for info/success
 *   - every variant mounts without errors
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Alert from './Alert.vue';

import type { AlertVariant } from './types.js';

const ALL_VARIANTS: readonly AlertVariant[] = ['info', 'success', 'warning', 'error'] as const;

describe('Alert.vue', () => {
  it('renders default slot content inside a <div class="alert">', () => {
    const wrapper = mount(Alert, {
      slots: { default: 'Mensaje de prueba' },
    });
    const root = wrapper.element as HTMLElement;
    expect(root.tagName).toBe('DIV');
    expect(root.classList.contains('alert')).toBe(true);
    expect(wrapper.text()).toContain('Mensaje de prueba');
  });

  it('defaults to variant="info", dismissible=false, no title, no custom icon', () => {
    const wrapper = mount(Alert, { slots: { default: 'x' } });
    expect(wrapper.classes()).toContain('alert--info');
    expect(wrapper.find('.alert-title').exists()).toBe(false);
    expect(wrapper.find('.alert-dismiss').exists()).toBe(false);
  });

  it.each(ALL_VARIANTS)('applies the variant modifier class for "%s"', (variant) => {
    const wrapper = mount(Alert, {
      props: { variant },
      slots: { default: 'body' },
    });
    expect(wrapper.classes()).toContain(`alert--${variant}`);
  });

  it('renders a title paragraph when title prop is provided', () => {
    const wrapper = mount(Alert, {
      props: { title: 'Advertencia' },
      slots: { default: 'Detalle del mensaje' },
    });
    const title = wrapper.find('.alert-title');
    expect(title.exists()).toBe(true);
    expect(title.text()).toBe('Advertencia');
  });

  it('does not render a title paragraph when title is not provided', () => {
    const wrapper = mount(Alert, { slots: { default: 'body' } });
    expect(wrapper.find('.alert-title').exists()).toBe(false);
  });

  it('renders a dismiss button when dismissible is true', () => {
    const wrapper = mount(Alert, {
      props: { dismissible: true },
      slots: { default: 'body' },
    });
    const btn = wrapper.find('.alert-dismiss');
    expect(btn.exists()).toBe(true);
    expect(btn.attributes('aria-label')).toBe('Cerrar alerta');
  });

  it('emits "dismiss" when the close button is clicked', async () => {
    const wrapper = mount(Alert, {
      props: { dismissible: true },
      slots: { default: 'body' },
    });
    await wrapper.find('.alert-dismiss').trigger('click');
    expect(wrapper.emitted('dismiss')).toHaveLength(1);
  });

  it('does not render a dismiss button when dismissible is false', () => {
    const wrapper = mount(Alert, {
      props: { dismissible: false },
      slots: { default: 'body' },
    });
    expect(wrapper.find('.alert-dismiss').exists()).toBe(false);
  });

  describe('ARIA roles', () => {
    it('uses role="alert" for error variant', () => {
      const wrapper = mount(Alert, {
        props: { variant: 'error' },
        slots: { default: 'error' },
      });
      expect(wrapper.attributes('role')).toBe('alert');
    });

    it('uses role="alert" for warning variant', () => {
      const wrapper = mount(Alert, {
        props: { variant: 'warning' },
        slots: { default: 'warning' },
      });
      expect(wrapper.attributes('role')).toBe('alert');
    });

    it('uses role="status" for info variant', () => {
      const wrapper = mount(Alert, {
        props: { variant: 'info' },
        slots: { default: 'info' },
      });
      expect(wrapper.attributes('role')).toBe('status');
    });

    it('uses role="status" for success variant', () => {
      const wrapper = mount(Alert, {
        props: { variant: 'success' },
        slots: { default: 'success' },
      });
      expect(wrapper.attributes('role')).toBe('status');
    });
  });

  describe('icon rendering', () => {
    it('renders a default icon per variant (Info for info)', () => {
      const wrapper = mount(Alert, {
        props: { variant: 'info' },
        slots: { default: 'body' },
      });
      const icon = wrapper.findComponent({ name: 'Icon' });
      expect(icon.exists()).toBe(true);
      expect(icon.props('name')).toBe('Info');
    });

    it('renders CheckCircle for success variant', () => {
      const wrapper = mount(Alert, {
        props: { variant: 'success' },
        slots: { default: 'body' },
      });
      const icons = wrapper.findAllComponents({ name: 'Icon' });
      expect(icons[0]!.props('name')).toBe('CheckCircle');
    });

    it('renders AlertTriangle for warning variant', () => {
      const wrapper = mount(Alert, {
        props: { variant: 'warning' },
        slots: { default: 'body' },
      });
      const icons = wrapper.findAllComponents({ name: 'Icon' });
      expect(icons[0]!.props('name')).toBe('AlertTriangle');
    });

    it('renders XCircle for error variant', () => {
      const wrapper = mount(Alert, {
        props: { variant: 'error' },
        slots: { default: 'body' },
      });
      const icons = wrapper.findAllComponents({ name: 'Icon' });
      expect(icons[0]!.props('name')).toBe('XCircle');
    });

    it('uses custom icon when icon prop is provided', () => {
      const wrapper = mount(Alert, {
        props: { variant: 'info', icon: 'Package' },
        slots: { default: 'body' },
      });
      const icon = wrapper.findComponent({ name: 'Icon' });
      expect(icon.props('name')).toBe('Package');
    });
  });

  it.each(ALL_VARIANTS)('mounts variant "%s" without errors', (variant) => {
    expect(() =>
      mount(Alert, {
        props: { variant, title: 'Test', dismissible: true },
        slots: { default: 'body' },
      }),
    ).not.toThrow();
  });
});
