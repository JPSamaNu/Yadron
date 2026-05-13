/**
 * Badge.spec.ts — exercises the public contract of `Badge.vue`.
 *
 * Covers requirements 31.1 (MVP component vocabulary) and 32.3
 * (quote winner chips render a `Badge.success`), plus design §6.7.
 *
 *   - default slot renders inside the pill
 *   - `variant` applies the correct modifier class
 *   - `size`, `rounded`, and `dot` apply as documented
 *   - the `dot` element is aria-hidden so the badge text remains the
 *     single source of accessible meaning
 *   - `icon` renders the Icon wrapper at the left position
 *   - every variant mounts without errors (renders exactly once)
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Badge from './Badge.vue';

import type { BadgeVariant } from './types.js';

const ALL_VARIANTS: readonly BadgeVariant[] = [
  'neutral',
  'primary',
  'success',
  'warning',
  'error',
  'info',
] as const;

describe('Badge.vue', () => {
  it('renders default slot content inside a <span class="badge">', () => {
    const wrapper = mount(Badge, {
      slots: { default: 'Más económico' },
    });
    const root = wrapper.element as HTMLElement;
    expect(root.tagName).toBe('SPAN');
    expect(root.classList.contains('badge')).toBe(true);
    expect(wrapper.text()).toBe('Más económico');
  });

  it('defaults to variant="neutral", size="md", rounded="full", dot=false, icon=undefined', () => {
    const wrapper = mount(Badge, { slots: { default: 'x' } });
    const classes = wrapper.classes();
    expect(classes).toContain('badge--neutral');
    expect(classes).toContain('badge--size-md');
    expect(classes).toContain('badge--rounded-full');
    expect(wrapper.find('.badge-dot').exists()).toBe(false);
    // No icon rendered by default
    expect(wrapper.findComponent({ name: 'Icon' }).exists()).toBe(false);
  });

  it.each(ALL_VARIANTS)('applies the variant modifier class for "%s"', (variant) => {
    const wrapper = mount(Badge, {
      props: { variant },
      slots: { default: variant },
    });
    expect(wrapper.classes()).toContain(`badge--${variant}`);
  });

  it.each(['sm', 'md'] as const)('applies the size modifier class for "%s"', (size) => {
    const wrapper = mount(Badge, {
      props: { size },
      slots: { default: 'x' },
    });
    expect(wrapper.classes()).toContain(`badge--size-${size}`);
  });

  it.each(['md', 'full'] as const)(
    'applies the rounded modifier class for "%s"',
    (rounded) => {
      const wrapper = mount(Badge, {
        props: { rounded },
        slots: { default: 'x' },
      });
      expect(wrapper.classes()).toContain(`badge--rounded-${rounded}`);
    },
  );

  it('renders a dot span with aria-hidden="true" when dot is true', () => {
    const wrapper = mount(Badge, {
      props: { dot: true, variant: 'success' },
      slots: { default: 'En tránsito' },
    });
    const dot = wrapper.find('.badge-dot');
    expect(dot.exists()).toBe(true);
    expect(dot.attributes('aria-hidden')).toBe('true');
    // Slot content is still present alongside the dot.
    expect(wrapper.text()).toBe('En tránsito');
  });

  it('omits the dot span by default', () => {
    const wrapper = mount(Badge, { slots: { default: 'x' } });
    expect(wrapper.find('.badge-dot').exists()).toBe(false);
  });

  it('renders an Icon component when icon prop is provided', () => {
    const wrapper = mount(Badge, {
      props: { icon: 'Package', variant: 'info' },
      slots: { default: 'Enviado' },
    });
    const icon = wrapper.findComponent({ name: 'Icon' });
    expect(icon.exists()).toBe(true);
    expect(icon.props('name')).toBe('Package');
  });

  it('passes matching size to Icon (sm badge → sm icon)', () => {
    const wrapper = mount(Badge, {
      props: { icon: 'Check', size: 'sm' },
      slots: { default: 'OK' },
    });
    const icon = wrapper.findComponent({ name: 'Icon' });
    expect(icon.props('size')).toBe('sm');
  });

  it('does not render Icon when icon prop is not provided', () => {
    const wrapper = mount(Badge, { slots: { default: 'x' } });
    expect(wrapper.findComponent({ name: 'Icon' }).exists()).toBe(false);
  });

  it('renders both dot and icon together when both props are set', () => {
    const wrapper = mount(Badge, {
      props: { dot: true, icon: 'AlertCircle', variant: 'error' },
      slots: { default: 'Error' },
    });
    expect(wrapper.find('.badge-dot').exists()).toBe(true);
    expect(wrapper.findComponent({ name: 'Icon' }).exists()).toBe(true);
    expect(wrapper.text()).toBe('Error');
  });

  it.each(ALL_VARIANTS)('mounts variant "%s" without errors', (variant) => {
    expect(() =>
      mount(Badge, {
        props: { variant, dot: true },
        slots: { default: variant },
      }),
    ).not.toThrow();
  });
});
