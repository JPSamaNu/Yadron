/**
 * Table.spec.ts — exercises the public contract of `Table.vue`.
 *
 * Covers requirement 31.1 (component vocabulary) and accessibility
 * semantics (native table elements, caption, keyboard-scrollable
 * wrapper).
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Table from './Table.vue';
import type { TableDensity } from './types.js';

/** Helper: minimal table content for slot injection. */
const HEADER_SLOT = `<tr><th scope="col">Name</th><th scope="col">Value</th></tr>`;
const BODY_SLOT = `<tr><td>Alpha</td><td>1</td></tr><tr><td>Beta</td><td>2</td></tr>`;
const FOOTER_SLOT = `<tr><td colspan="2">Total: 3</td></tr>`;

describe('Table.vue', () => {
  it('renders a native <table> inside a scrollable wrapper', () => {
    const wrapper = mount(Table, {
      slots: { default: BODY_SLOT },
    });

    const region = wrapper.find('[data-testid="y-table-wrapper"]');
    expect(region.exists()).toBe(true);
    expect(region.attributes('role')).toBe('region');
    expect(region.attributes('tabindex')).toBe('0');

    const table = wrapper.find('table');
    expect(table.exists()).toBe(true);
  });

  it('renders <thead> when header slot is provided', () => {
    const wrapper = mount(Table, {
      slots: { header: HEADER_SLOT, default: BODY_SLOT },
    });

    const thead = wrapper.find('thead');
    expect(thead.exists()).toBe(true);
    expect(thead.classes()).toContain('y-table__head');

    const ths = thead.findAll('th');
    expect(ths).toHaveLength(2);
    expect(ths[0]?.attributes('scope')).toBe('col');
  });

  it('does NOT render <thead> when header slot is absent', () => {
    const wrapper = mount(Table, {
      slots: { default: BODY_SLOT },
    });

    expect(wrapper.find('thead').exists()).toBe(false);
  });

  it('renders <tbody> with default slot content', () => {
    const wrapper = mount(Table, {
      slots: { default: BODY_SLOT },
    });

    const tbody = wrapper.find('tbody');
    expect(tbody.exists()).toBe(true);
    expect(tbody.classes()).toContain('y-table__body');

    const rows = tbody.findAll('tr');
    expect(rows).toHaveLength(2);
  });

  it('renders <tfoot> when footer slot is provided', () => {
    const wrapper = mount(Table, {
      slots: { default: BODY_SLOT, footer: FOOTER_SLOT },
    });

    const tfoot = wrapper.find('tfoot');
    expect(tfoot.exists()).toBe(true);
    expect(tfoot.classes()).toContain('y-table__foot');
    expect(tfoot.text()).toContain('Total: 3');
  });

  it('does NOT render <tfoot> when footer slot is absent', () => {
    const wrapper = mount(Table, {
      slots: { default: BODY_SLOT },
    });

    expect(wrapper.find('tfoot').exists()).toBe(false);
  });

  it('renders a <caption> when the caption prop is provided', () => {
    const wrapper = mount(Table, {
      props: { caption: 'Shipping rates' },
      slots: { default: BODY_SLOT },
    });

    const caption = wrapper.find('caption');
    expect(caption.exists()).toBe(true);
    expect(caption.text()).toBe('Shipping rates');
  });

  it('does NOT render <caption> when caption prop is absent', () => {
    const wrapper = mount(Table, {
      slots: { default: BODY_SLOT },
    });

    expect(wrapper.find('caption').exists()).toBe(false);
  });

  describe('density', () => {
    const DENSITIES: readonly TableDensity[] = ['compact', 'comfortable'] as const;

    it('defaults to comfortable density', () => {
      const wrapper = mount(Table, {
        slots: { default: BODY_SLOT },
      });

      const table = wrapper.find('table');
      expect(table.classes()).toContain('y-table--comfortable');
      expect(table.attributes('data-density')).toBe('comfortable');
    });

    it.each(DENSITIES)('applies density class for density=%s', (density) => {
      const wrapper = mount(Table, {
        props: { density },
        slots: { default: BODY_SLOT },
      });

      const table = wrapper.find('table');
      expect(table.classes()).toContain(`y-table--${density}`);
      expect(table.attributes('data-density')).toBe(density);
    });
  });

  describe('striped', () => {
    it('applies striped class when striped=true', () => {
      const wrapper = mount(Table, {
        props: { striped: true },
        slots: { default: BODY_SLOT },
      });

      expect(wrapper.find('table').classes()).toContain('y-table--striped');
      expect(wrapper.find('table').attributes('data-striped')).toBe('true');
    });

    it('does NOT apply striped class when striped=false (default)', () => {
      const wrapper = mount(Table, {
        slots: { default: BODY_SLOT },
      });

      expect(wrapper.find('table').classes()).not.toContain('y-table--striped');
      expect(wrapper.find('table').attributes('data-striped')).toBeUndefined();
    });
  });

  describe('hoverable', () => {
    it('applies hoverable class when hoverable=true', () => {
      const wrapper = mount(Table, {
        props: { hoverable: true },
        slots: { default: BODY_SLOT },
      });

      expect(wrapper.find('table').classes()).toContain('y-table--hoverable');
      expect(wrapper.find('table').attributes('data-hoverable')).toBe('true');
    });

    it('does NOT apply hoverable class when hoverable=false (default)', () => {
      const wrapper = mount(Table, {
        slots: { default: BODY_SLOT },
      });

      expect(wrapper.find('table').classes()).not.toContain('y-table--hoverable');
      expect(wrapper.find('table').attributes('data-hoverable')).toBeUndefined();
    });
  });

  describe('accessibility', () => {
    it('scroll wrapper has role="region" and tabindex for keyboard scrolling', () => {
      const wrapper = mount(Table, {
        slots: { default: BODY_SLOT },
      });

      const region = wrapper.find('[data-testid="y-table-wrapper"]');
      expect(region.attributes('role')).toBe('region');
      expect(region.attributes('tabindex')).toBe('0');
      expect(region.attributes('aria-label')).toBe('Scrollable table');
    });

    it('renders all semantic table elements together', () => {
      const wrapper = mount(Table, {
        props: { caption: 'Test table' },
        slots: {
          header: HEADER_SLOT,
          default: BODY_SLOT,
          footer: FOOTER_SLOT,
        },
      });

      // All semantic elements present
      expect(wrapper.find('table').exists()).toBe(true);
      expect(wrapper.find('caption').exists()).toBe(true);
      expect(wrapper.find('thead').exists()).toBe(true);
      expect(wrapper.find('tbody').exists()).toBe(true);
      expect(wrapper.find('tfoot').exists()).toBe(true);
    });
  });
});
