/**
 * Breadcrumb.spec.ts — exercises the public contract of `Breadcrumb.vue`.
 *
 * Covers design §6.7 (MVP component vocabulary — Breadcrumb):
 *
 *   - renders a <nav> with aria-label="Breadcrumb"
 *   - renders an ordered list (<ol>) of items
 *   - non-current items render as <a> links with href
 *   - current/last item renders as <span> with aria-current="page"
 *   - separators are aria-hidden and use the Icon component
 *   - custom separator icon name is passed through
 *   - last item defaults to current when no explicit `current` flag
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Breadcrumb from './Breadcrumb.vue';
import type { BreadcrumbItem } from './types.js';

const BASIC_ITEMS: BreadcrumbItem[] = [
  { label: 'Inicio', href: '/' },
  { label: 'Envíos', href: '/envios' },
  { label: 'Detalle #1234' },
];

describe('Breadcrumb.vue', () => {
  it('renders a <nav> element with aria-label="Breadcrumb"', () => {
    const wrapper = mount(Breadcrumb, { props: { items: BASIC_ITEMS } });
    const nav = wrapper.find('nav');
    expect(nav.exists()).toBe(true);
    expect(nav.attributes('aria-label')).toBe('Breadcrumb');
  });

  it('renders an ordered list (<ol>) inside the nav', () => {
    const wrapper = mount(Breadcrumb, { props: { items: BASIC_ITEMS } });
    const ol = wrapper.find('ol');
    expect(ol.exists()).toBe(true);
  });

  it('renders one <li> per item', () => {
    const wrapper = mount(Breadcrumb, { props: { items: BASIC_ITEMS } });
    const items = wrapper.findAll('li');
    expect(items).toHaveLength(3);
  });

  it('renders non-current items as <a> links with correct href', () => {
    const wrapper = mount(Breadcrumb, { props: { items: BASIC_ITEMS } });
    const links = wrapper.findAll('a');
    expect(links).toHaveLength(2);
    expect(links[0].attributes('href')).toBe('/');
    expect(links[0].text()).toBe('Inicio');
    expect(links[1].attributes('href')).toBe('/envios');
    expect(links[1].text()).toBe('Envíos');
  });

  it('renders the last item as current with aria-current="page" (no link)', () => {
    const wrapper = mount(Breadcrumb, { props: { items: BASIC_ITEMS } });
    const current = wrapper.find('[aria-current="page"]');
    expect(current.exists()).toBe(true);
    expect(current.text()).toBe('Detalle #1234');
    expect(current.element.tagName).toBe('SPAN');
  });

  it('respects explicit current flag on a non-last item', () => {
    const items: BreadcrumbItem[] = [
      { label: 'Home', href: '/' },
      { label: 'Middle', href: '/mid', current: true },
      { label: 'Last', href: '/last' },
    ];
    const wrapper = mount(Breadcrumb, { props: { items } });
    const current = wrapper.find('[aria-current="page"]');
    expect(current.text()).toBe('Middle');
    // Last item without current flag still renders as link
    const links = wrapper.findAll('a');
    expect(links.some((l) => l.text() === 'Last')).toBe(true);
  });

  it('renders separators between items with aria-hidden="true"', () => {
    const wrapper = mount(Breadcrumb, { props: { items: BASIC_ITEMS } });
    const separators = wrapper.findAll('.breadcrumb-separator');
    // N-1 separators for N items
    expect(separators).toHaveLength(2);
    separators.forEach((sep) => {
      expect(sep.attributes('aria-hidden')).toBe('true');
    });
  });

  it('renders Icon component in separators with default ChevronRight', () => {
    const wrapper = mount(Breadcrumb, { props: { items: BASIC_ITEMS } });
    const separators = wrapper.findAll('.breadcrumb-separator');
    separators.forEach((sep) => {
      const icon = sep.findComponent({ name: 'Icon' });
      expect(icon.exists()).toBe(true);
      expect(icon.props('name')).toBe('ChevronRight');
    });
  });

  it('passes custom separator icon name to Icon components', () => {
    const wrapper = mount(Breadcrumb, {
      props: { items: BASIC_ITEMS, separator: 'Slash' },
    });
    const separators = wrapper.findAll('.breadcrumb-separator');
    separators.forEach((sep) => {
      const icon = sep.findComponent({ name: 'Icon' });
      expect(icon.exists()).toBe(true);
      expect(icon.props('name')).toBe('Slash');
    });
  });

  it('does not render a separator after the last item', () => {
    const wrapper = mount(Breadcrumb, { props: { items: BASIC_ITEMS } });
    const lastLi = wrapper.findAll('li').at(-1)!;
    expect(lastLi.find('.breadcrumb-separator').exists()).toBe(false);
  });

  it('handles a single item (renders as current, no separators)', () => {
    const items: BreadcrumbItem[] = [{ label: 'Home' }];
    const wrapper = mount(Breadcrumb, { props: { items } });
    const current = wrapper.find('[aria-current="page"]');
    expect(current.exists()).toBe(true);
    expect(current.text()).toBe('Home');
    expect(wrapper.findAll('.breadcrumb-separator')).toHaveLength(0);
    expect(wrapper.findAll('a')).toHaveLength(0);
  });

  it('applies breadcrumb-link class to link items', () => {
    const wrapper = mount(Breadcrumb, { props: { items: BASIC_ITEMS } });
    const links = wrapper.findAll('a');
    links.forEach((link) => {
      expect(link.classes()).toContain('breadcrumb-link');
    });
  });

  it('applies breadcrumb-current class to the current item', () => {
    const wrapper = mount(Breadcrumb, { props: { items: BASIC_ITEMS } });
    const current = wrapper.find('[aria-current="page"]');
    expect(current.classes()).toContain('breadcrumb-current');
  });
});
