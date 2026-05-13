/**
 * Button.spec.ts — exercises the public contract of `Button.vue`.
 *
 * Covers requirements 31.1 (component vocabulary), 26.2 (native
 * `<button>` semantics), and 26.4 (outline-based focus ring — verified
 * via the CSS class / data attribute wiring since jsdom does not
 * compute `:focus-visible` outlines).
 *
 * Matrix coverage for variants and sizes uses `propMatrix` so adding a
 * new variant or size in `types.ts` surfaces here as failing rows
 * rather than silently regressing.
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Button from './Button.vue';
import type { ButtonSize, ButtonVariant } from './types.js';
import { propMatrix } from '../../tests/propMatrix.js';

const VARIANTS: readonly ButtonVariant[] = [
  'primary',
  'secondary',
  'tertiary',
  'ghost',
  'destructive',
  'danger',
] as const;

const SIZES: readonly ButtonSize[] = ['sm', 'md', 'lg'] as const;

describe('Button.vue', () => {
  it('renders a native <button> with default variant/size/type', () => {
    const wrapper = mount(Button, { slots: { default: 'Contratar' } });
    const button = wrapper.find('button');

    expect(button.exists()).toBe(true);
    // Native semantics — see requirement 26.2.
    expect(button.element.tagName).toBe('BUTTON');
    // `type="button"` is the default so Enter inside a form does not submit.
    expect(button.attributes('type')).toBe('button');
    // Default variant / size land as classes + data attributes.
    expect(button.classes()).toContain('y-button--primary');
    expect(button.classes()).toContain('y-button--md');
    expect(button.attributes('data-variant')).toBe('primary');
    expect(button.attributes('data-size')).toBe('md');
    // Default slot renders.
    expect(button.text()).toContain('Contratar');
  });

  it.each(propMatrix({ variant: VARIANTS, size: SIZES }))(
    'applies variant/size classes for variant=$variant size=$size',
    ({ variant, size }) => {
      const wrapper = mount(Button, {
        props: { variant, size },
        slots: { default: 'X' },
      });
      const el = wrapper.find('button');

      // `danger` normalizes to `destructive` in CSS classes.
      const expectedVariantClass =
        variant === 'danger' ? 'y-button--destructive' : `y-button--${variant}`;
      expect(el.classes()).toContain(expectedVariantClass);
      expect(el.classes()).toContain(`y-button--${size}`);
      // data-variant preserves the original prop value for test selectors.
      expect(el.attributes('data-variant')).toBe(variant);
      expect(el.attributes('data-size')).toBe(size);
    },
  );

  it('respects the `type` prop for form wiring', () => {
    const wrapper = mount(Button, {
      props: { type: 'submit' },
      slots: { default: 'Guardar' },
    });
    expect(wrapper.find('button').attributes('type')).toBe('submit');
  });

  it('renders iconLeft before the label via the Icon wrapper', () => {
    const wrapper = mount(Button, {
      props: { iconLeft: 'Plus' },
      slots: { default: 'Nueva guía' },
    });

    const left = wrapper.find('[data-testid="y-button-icon-left"]');
    expect(left.exists()).toBe(true);
    // `Icon` renders an <svg> for known Lucide names.
    expect(left.element.tagName.toLowerCase()).toBe('svg');
    // No right-side icon rendered when only iconLeft is provided.
    expect(wrapper.find('[data-testid="y-button-icon-right"]').exists()).toBe(
      false,
    );
  });

  it('renders iconRight after the label via the Icon wrapper', () => {
    const wrapper = mount(Button, {
      props: { iconRight: 'ArrowRight' },
      slots: { default: 'Siguiente' },
    });

    const right = wrapper.find('[data-testid="y-button-icon-right"]');
    expect(right.exists()).toBe(true);
    expect(right.element.tagName.toLowerCase()).toBe('svg');
    expect(wrapper.find('[data-testid="y-button-icon-left"]').exists()).toBe(
      false,
    );
  });

  it('replaces the left icon with a spinner when loading', () => {
    const wrapper = mount(Button, {
      props: { loading: true, iconLeft: 'Plus' },
      slots: { default: 'Procesando' },
    });
    const button = wrapper.find('button');

    // aria-busy exposed, native + aria-disabled set for assistive tech.
    expect(button.attributes('aria-busy')).toBe('true');
    expect(button.attributes('disabled')).toBeDefined();
    expect(button.attributes('aria-disabled')).toBe('true');

    // Spinner rendered, and the plain left-icon slot is NOT rendered —
    // the visual width stays stable (design §6.7).
    expect(wrapper.find('[data-testid="y-button-spinner"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="y-button-icon-left"]').exists()).toBe(
      false,
    );
  });

  it('does not render a spinner when not loading', () => {
    const wrapper = mount(Button, { slots: { default: 'OK' } });
    expect(wrapper.find('[data-testid="y-button-spinner"]').exists()).toBe(
      false,
    );
    expect(wrapper.find('button').attributes('aria-busy')).toBeUndefined();
  });

  it('sets disabled + aria-disabled when `disabled` is true', () => {
    const wrapper = mount(Button, {
      props: { disabled: true },
      slots: { default: 'No disponible' },
    });
    const button = wrapper.find('button');
    expect(button.attributes('disabled')).toBeDefined();
    expect(button.attributes('aria-disabled')).toBe('true');
  });

  it('emits click when not disabled or loading', async () => {
    const wrapper = mount(Button, { slots: { default: 'OK' } });

    await wrapper.find('button').trigger('click');

    const clicks = wrapper.emitted('click');
    expect(clicks).toBeDefined();
    expect(clicks).toHaveLength(1);
    // The native event payload is forwarded so consumers can inspect it.
    expect(clicks?.[0]?.[0]).toBeInstanceOf(MouseEvent);
  });

  it('does NOT emit click when disabled', async () => {
    const wrapper = mount(Button, {
      props: { disabled: true },
      slots: { default: 'No' },
    });

    await wrapper.find('button').trigger('click');

    expect(wrapper.emitted('click')).toBeUndefined();
  });

  it('does NOT emit click when loading', async () => {
    const wrapper = mount(Button, {
      props: { loading: true },
      slots: { default: 'Wait' },
    });

    await wrapper.find('button').trigger('click');

    expect(wrapper.emitted('click')).toBeUndefined();
  });

  describe('danger variant (alias for destructive)', () => {
    it('maps danger to destructive CSS class', () => {
      const wrapper = mount(Button, {
        props: { variant: 'danger' },
        slots: { default: 'Eliminar' },
      });
      const button = wrapper.find('button');
      expect(button.classes()).toContain('y-button--destructive');
      expect(button.classes()).not.toContain('y-button--danger');
      // data-variant preserves the original prop for test selectors.
      expect(button.attributes('data-variant')).toBe('danger');
    });
  });

  describe('as="a" (link rendering)', () => {
    it('renders an <a> element with role="button"', () => {
      const wrapper = mount(Button, {
        props: { as: 'a', href: 'https://yadron.mx' },
        slots: { default: 'Ir a Yadron' },
      });
      const link = wrapper.find('a');

      expect(link.exists()).toBe(true);
      expect(link.element.tagName).toBe('A');
      expect(link.attributes('role')).toBe('button');
      expect(link.attributes('href')).toBe('https://yadron.mx');
      // No <button> rendered.
      expect(wrapper.find('button').exists()).toBe(false);
    });

    it('applies variant and size classes on the <a> element', () => {
      const wrapper = mount(Button, {
        props: { as: 'a', href: '/test', variant: 'secondary', size: 'lg' },
        slots: { default: 'Link' },
      });
      const link = wrapper.find('a');

      expect(link.classes()).toContain('y-button--secondary');
      expect(link.classes()).toContain('y-button--lg');
    });

    it('passes target and rel attributes', () => {
      const wrapper = mount(Button, {
        props: {
          as: 'a',
          href: 'https://yadron.mx',
          target: '_blank',
          rel: 'noopener noreferrer',
        },
        slots: { default: 'External' },
      });
      const link = wrapper.find('a');

      expect(link.attributes('target')).toBe('_blank');
      expect(link.attributes('rel')).toBe('noopener noreferrer');
    });

    it('sets aria-disabled and removes href when disabled', () => {
      const wrapper = mount(Button, {
        props: { as: 'a', href: 'https://yadron.mx', disabled: true },
        slots: { default: 'Disabled link' },
      });
      const link = wrapper.find('a');

      expect(link.attributes('aria-disabled')).toBe('true');
      // href is removed so the link is not navigable.
      expect(link.attributes('href')).toBeUndefined();
      // tabindex -1 removes from tab order.
      expect(link.attributes('tabindex')).toBe('-1');
    });

    it('does NOT emit click when disabled (link)', async () => {
      const wrapper = mount(Button, {
        props: { as: 'a', href: '/test', disabled: true },
        slots: { default: 'No' },
      });

      await wrapper.find('a').trigger('click');

      expect(wrapper.emitted('click')).toBeUndefined();
    });

    it('emits click when not disabled (link)', async () => {
      const wrapper = mount(Button, {
        props: { as: 'a', href: '/test' },
        slots: { default: 'Click me' },
      });

      await wrapper.find('a').trigger('click');

      const clicks = wrapper.emitted('click');
      expect(clicks).toBeDefined();
      expect(clicks).toHaveLength(1);
    });

    it('shows spinner and sets aria-busy when loading (link)', () => {
      const wrapper = mount(Button, {
        props: { as: 'a', href: '/test', loading: true, iconLeft: 'Plus' },
        slots: { default: 'Loading' },
      });
      const link = wrapper.find('a');

      expect(link.attributes('aria-busy')).toBe('true');
      expect(link.attributes('aria-disabled')).toBe('true');
      expect(wrapper.find('[data-testid="y-button-spinner"]').exists()).toBe(
        true,
      );
    });
  });
});
