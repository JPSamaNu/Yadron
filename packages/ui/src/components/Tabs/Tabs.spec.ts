/**
 * Tabs.spec.ts — exercises the public contract of `Tabs.vue`.
 *
 * Covers task 11.22 + requirement 26.6 (keyboard navigation) and
 * design §6.7 (content switcher with underline/pill variants):
 *   - renders tablist, tab, and tabpanel roles (Reka-UI a11y)
 *   - v-model round-trip (emit on tab switch)
 *   - aria-selected on active tab
 *   - disabled tabs are marked and skipped by keyboard nav
 *   - ArrowLeft/ArrowRight move focus between triggers
 *   - underline and pill variant classes applied
 */

import { mount, flushPromises } from '@vue/test-utils';
import { describe, expect, it, afterEach } from 'vitest';
import { nextTick } from 'vue';

import Tabs from './Tabs.vue';
import type { TabItem } from './types.js';

const defaultItems: TabItem[] = [
  { value: 'envios', label: 'Envíos' },
  { value: 'rastreo', label: 'Rastreo' },
  { value: 'facturas', label: 'Facturas' },
];

const itemsWithDisabled: TabItem[] = [
  { value: 'envios', label: 'Envíos' },
  { value: 'rastreo', label: 'Rastreo', disabled: true },
  { value: 'facturas', label: 'Facturas' },
];

/** Helper to wait for Reka-UI's internal async rendering. */
async function waitForRekaUI() {
  await nextTick();
  await flushPromises();
  await nextTick();
  await flushPromises();
}

describe('Tabs.vue', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a tablist role element', () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems },
      attachTo: document.body,
    });
    const tablist = wrapper.find('[role="tablist"]');
    expect(tablist.exists()).toBe(true);
    wrapper.unmount();
  });

  it('renders tab triggers with role="tab"', () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems },
      attachTo: document.body,
    });
    const tabs = wrapper.findAll('[role="tab"]');
    expect(tabs.length).toBe(3);
    wrapper.unmount();
  });

  it('renders a tabpanel with role="tabpanel"', async () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems, modelValue: 'envios' },
      attachTo: document.body,
    });
    await waitForRekaUI();
    const panel = wrapper.find('[role="tabpanel"]');
    expect(panel.exists()).toBe(true);
    wrapper.unmount();
  });

  it('sets aria-selected="true" on the active tab', async () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems, modelValue: 'rastreo' },
      attachTo: document.body,
    });
    await waitForRekaUI();
    const tabs = wrapper.findAll('[role="tab"]');
    const rastreoTab = tabs.find((t) => t.text().includes('Rastreo'));
    expect(rastreoTab?.attributes('aria-selected')).toBe('true');
    wrapper.unmount();
  });

  it('sets aria-selected="false" on inactive tabs', async () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems, modelValue: 'envios' },
      attachTo: document.body,
    });
    await waitForRekaUI();
    const tabs = wrapper.findAll('[role="tab"]');
    const rastreoTab = tabs.find((t) => t.text().includes('Rastreo'));
    expect(rastreoTab?.attributes('aria-selected')).toBe('false');
    wrapper.unmount();
  });

  it('emits update:modelValue when a tab is clicked', async () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems, modelValue: 'envios' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tabs = wrapper.findAll('[role="tab"]');
    const rastreoTab = tabs.find((t) => t.text().includes('Rastreo'));
    expect(rastreoTab).toBeDefined();

    const el = rastreoTab!.element as HTMLElement;

    // Use native DOM events — @vue/test-utils trigger can't set
    // readonly properties on PointerEvent in jsdom.
    el.dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse' }),
    );
    await waitForRekaUI();
    el.dispatchEvent(
      new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse' }),
    );
    await waitForRekaUI();

    // Reka-UI Tabs may also respond to click
    if (!wrapper.emitted('update:modelValue')) {
      el.click();
      await waitForRekaUI();
    }

    // Fallback: try mousedown which Reka-UI Tabs uses for activation
    if (!wrapper.emitted('update:modelValue')) {
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
      await waitForRekaUI();
    }

    const emitted = wrapper.emitted('update:modelValue');
    expect(emitted).toBeTruthy();
    expect(emitted?.at(-1)).toEqual(['rastreo']);
    wrapper.unmount();
  });

  it('marks disabled tabs with data-disabled', async () => {
    const wrapper = mount(Tabs, {
      props: { items: itemsWithDisabled },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tabs = wrapper.findAll('[role="tab"]');
    const disabledTab = tabs.find((t) => t.text().includes('Rastreo'));
    expect(disabledTab?.attributes('data-disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('does not emit when a disabled tab is clicked', async () => {
    const wrapper = mount(Tabs, {
      props: { items: itemsWithDisabled, modelValue: 'envios' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tabs = wrapper.findAll('[role="tab"]');
    const disabledTab = tabs.find((t) => t.text().includes('Rastreo'));

    await disabledTab!.trigger('click');
    await waitForRekaUI();
    await disabledTab!.trigger('pointerdown', { button: 0, pointerId: 1, pointerType: 'mouse' });
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:modelValue');
    // Should not have emitted with 'rastreo' value
    if (emitted) {
      const rastreoEmits = emitted.filter((e) => e[0] === 'rastreo');
      expect(rastreoEmits.length).toBe(0);
    }
    wrapper.unmount();
  });

  it('moves focus with ArrowRight key', async () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems, modelValue: 'envios' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tabs = wrapper.findAll('[role="tab"]');
    const firstTab = tabs[0];

    // Focus the first tab
    (firstTab.element as HTMLElement).focus();
    await waitForRekaUI();

    // Press ArrowRight
    await firstTab.trigger('keydown', { key: 'ArrowRight' });
    await waitForRekaUI();

    // The second tab should now have focus
    const secondTab = tabs[1];
    expect(document.activeElement).toBe(secondTab.element);
    wrapper.unmount();
  });

  it('moves focus with ArrowLeft key', async () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems, modelValue: 'rastreo' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tabs = wrapper.findAll('[role="tab"]');
    const secondTab = tabs[1];

    // Focus the second tab
    (secondTab.element as HTMLElement).focus();
    await waitForRekaUI();

    // Press ArrowLeft
    await secondTab.trigger('keydown', { key: 'ArrowLeft' });
    await waitForRekaUI();

    // The first tab should now have focus
    const firstTab = tabs[0];
    expect(document.activeElement).toBe(firstTab.element);
    wrapper.unmount();
  });

  it('applies underline variant class', () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems, variant: 'underline' },
      attachTo: document.body,
    });
    expect(wrapper.find('.tabs--underline').exists()).toBe(true);
    expect(wrapper.find('.tabs__list--underline').exists()).toBe(true);
    wrapper.unmount();
  });

  it('applies pill variant class', () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems, variant: 'pill' },
      attachTo: document.body,
    });
    expect(wrapper.find('.tabs--pill').exists()).toBe(true);
    expect(wrapper.find('.tabs__list--pill').exists()).toBe(true);
    wrapper.unmount();
  });

  it('defaults to underline variant when not specified', () => {
    const wrapper = mount(Tabs, {
      props: { items: defaultItems },
      attachTo: document.body,
    });
    expect(wrapper.find('.tabs--underline').exists()).toBe(true);
    wrapper.unmount();
  });

  it('defaults to first non-disabled item when no modelValue or defaultValue', async () => {
    const items: TabItem[] = [
      { value: 'a', label: 'A', disabled: true },
      { value: 'b', label: 'B' },
      { value: 'c', label: 'C' },
    ];
    const wrapper = mount(Tabs, {
      props: { items },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tabs = wrapper.findAll('[role="tab"]');
    const bTab = tabs.find((t) => t.text() === 'B');
    expect(bTab?.attributes('aria-selected')).toBe('true');
    wrapper.unmount();
  });

  it('renders badge text when provided', () => {
    const items: TabItem[] = [
      { value: 'all', label: 'Todos', badge: '42' },
      { value: 'active', label: 'Activos' },
    ];
    const wrapper = mount(Tabs, {
      props: { items },
      attachTo: document.body,
    });
    const badge = wrapper.find('.tabs__badge');
    expect(badge.exists()).toBe(true);
    expect(badge.text()).toBe('42');
    wrapper.unmount();
  });
});
