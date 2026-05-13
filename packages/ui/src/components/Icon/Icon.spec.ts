/**
 * Icon.spec.ts — exercises the public contract of `Icon.vue`.
 *
 * Covers requirement 31.5 and design §6.6:
 *   - renders a known Lucide icon by PascalCase name
 *   - `size` maps to the documented pixel values
 *   - a11y swaps between `role="img" + aria-label` and `aria-hidden`
 *   - unknown names degrade gracefully (no throw, nothing rendered)
 */

import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';

import Icon from './Icon.vue';
import { ICON_SIZE_PX } from './sizes.js';

describe('Icon.vue', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the requested Lucide icon as an <svg>', () => {
    const wrapper = mount(Icon, { props: { name: 'Package' } });
    const svg = wrapper.find('svg');
    expect(svg.exists()).toBe(true);
    // Lucide tags each icon with a data-lucide attribute matching its kebab name.
    expect(svg.attributes('class') ?? '').toContain('lucide');
  });

  it.each([
    ['sm', ICON_SIZE_PX.sm],
    ['md', ICON_SIZE_PX.md],
    ['lg', ICON_SIZE_PX.lg],
  ] as const)('maps size="%s" to %i px width/height', (size, expected) => {
    const wrapper = mount(Icon, { props: { name: 'Package', size } });
    const svg = wrapper.find('svg');
    expect(svg.attributes('width')).toBe(String(expected));
    expect(svg.attributes('height')).toBe(String(expected));
  });

  it('defaults size to "md"', () => {
    const wrapper = mount(Icon, { props: { name: 'Package' } });
    expect(wrapper.find('svg').attributes('width')).toBe(
      String(ICON_SIZE_PX.md),
    );
  });

  it('is hidden from assistive tech when no label is provided', () => {
    const wrapper = mount(Icon, { props: { name: 'Package' } });
    const svg = wrapper.find('svg');
    expect(svg.attributes('aria-hidden')).toBe('true');
    expect(svg.attributes('role')).toBeUndefined();
    expect(svg.attributes('aria-label')).toBeUndefined();
  });

  it('exposes role="img" + aria-label when a label is provided', () => {
    const wrapper = mount(Icon, {
      props: { name: 'Truck', label: 'Envío en tránsito' },
    });
    const svg = wrapper.find('svg');
    expect(svg.attributes('role')).toBe('img');
    expect(svg.attributes('aria-label')).toBe('Envío en tránsito');
    expect(svg.attributes('aria-hidden')).toBeUndefined();
  });

  it('renders nothing and warns (does not throw) for an unknown name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expect(() =>
      mount(Icon, { props: { name: 'DefinitelyNotAnIcon' } }),
    ).not.toThrow();

    const wrapper = mount(Icon, { props: { name: 'DefinitelyNotAnIcon' } });
    expect(wrapper.find('svg').exists()).toBe(false);
    expect(warn).toHaveBeenCalled();
    // Warning must mention the offending name so authors can locate it.
    const message = warn.mock.calls.flat().join(' ');
    expect(message).toContain('DefinitelyNotAnIcon');
  });
});
