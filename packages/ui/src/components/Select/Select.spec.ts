/**
 * Select.spec.ts — exercises the public contract of `Select.vue`.
 *
 * Covers task 11.9 + requirement 26.7 (aria-invalid on validation error)
 * and design §6.7 (single-value dropdown):
 *   - renders a trigger with placeholder when no value selected
 *   - v-model round-trip (emit on selection)
 *   - error truthy → aria-invalid="true", falsy → attribute absent
 *   - error string renders as a sibling role="alert" message
 *   - disabled state prevents interaction
 *   - options render in the dropdown
 *   - disabled options are marked appropriately
 *
 * Note: Reka-UI uses portal rendering for dropdown content. In jsdom,
 * portal content is appended to `document.body`. Tests that need the
 * dropdown open use `defaultOpen: true` to bypass pointer event
 * limitations in jsdom. Pointer capture polyfills are in
 * `src/tests/setup.ts`.
 */

import { mount, flushPromises } from '@vue/test-utils';
import { describe, expect, it, afterEach } from 'vitest';
import { nextTick } from 'vue';

import Select from './Select.vue';
import type { SelectOption } from './types.js';

const defaultOptions: SelectOption[] = [
  { value: 'fedex', label: 'FedEx' },
  { value: 'estafeta', label: 'Estafeta' },
  { value: 'dhl', label: 'DHL Express' },
];

const optionsWithDisabled: SelectOption[] = [
  ...defaultOptions,
  { value: 'ups', label: 'UPS', disabled: true },
];

/** Helper to wait for Reka-UI's internal async rendering. */
async function waitForRekaUI() {
  await nextTick();
  await flushPromises();
  await nextTick();
  await flushPromises();
}

describe('Select.vue', () => {
  afterEach(() => {
    // Clean up any portal content left in the body
    document.body.innerHTML = '';
  });

  it('renders a trigger element with combobox role', () => {
    const wrapper = mount(Select, {
      props: { options: defaultOptions },
      attachTo: document.body,
    });
    const trigger = wrapper.find('[role="combobox"]');
    expect(trigger.exists()).toBe(true);
    wrapper.unmount();
  });

  it('displays placeholder text when no value is selected', () => {
    const wrapper = mount(Select, {
      props: {
        options: defaultOptions,
        placeholder: 'Selecciona…',
      },
      attachTo: document.body,
    });
    const trigger = wrapper.find('[role="combobox"]');
    expect(trigger.text()).toContain('Selecciona…');
    wrapper.unmount();
  });

  it('displays the selected option label when modelValue is set', async () => {
    const wrapper = mount(Select, {
      props: {
        options: defaultOptions,
        modelValue: 'estafeta',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();
    const trigger = wrapper.find('[role="combobox"]');
    expect(trigger.text()).toContain('Estafeta');
    wrapper.unmount();
  });

  it('emits update:modelValue when an option is selected', async () => {
    const wrapper = mount(Select, {
      props: {
        options: defaultOptions,
        modelValue: undefined,
        defaultOpen: true,
        usePortal: false,
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    // Find options rendered inline
    const items = document.querySelectorAll('[role="option"]');
    expect(items.length).toBeGreaterThan(0);

    // Find the Estafeta option
    const estafetaItem = Array.from(items).find((el) =>
      el.textContent?.includes('Estafeta'),
    );
    expect(estafetaItem).toBeDefined();

    // Reka-UI SelectItem uses pointerup for selection
    const pointerdownEvent = new PointerEvent('pointerdown', {
      bubbles: true,
      button: 0,
      pointerId: 1,
      pointerType: 'mouse',
    });
    const pointerupEvent = new PointerEvent('pointerup', {
      bubbles: true,
      button: 0,
      pointerId: 1,
      pointerType: 'mouse',
    });
    (estafetaItem as HTMLElement).dispatchEvent(pointerdownEvent);
    await waitForRekaUI();
    (estafetaItem as HTMLElement).dispatchEvent(pointerupEvent);
    await waitForRekaUI();

    // If pointerup didn't work, try click
    if (!wrapper.emitted('update:modelValue')) {
      (estafetaItem as HTMLElement).click();
      await waitForRekaUI();
    }

    const emitted = wrapper.emitted('update:modelValue');
    expect(emitted).toBeTruthy();
    expect(emitted?.at(-1)).toEqual(['estafeta']);

    wrapper.unmount();
  });

  it('sets aria-invalid="true" when error is truthy', () => {
    const wrapper = mount(Select, {
      props: {
        options: defaultOptions,
        error: 'Campo requerido',
      },
      attachTo: document.body,
    });
    const trigger = wrapper.find('[role="combobox"]');
    expect(trigger.attributes('aria-invalid')).toBe('true');
    wrapper.unmount();
  });

  it('omits aria-invalid when error is falsy', () => {
    const wrapper = mount(Select, {
      props: { options: defaultOptions, error: false },
      attachTo: document.body,
    });
    const trigger = wrapper.find('[role="combobox"]');
    expect(trigger.attributes('aria-invalid')).toBeUndefined();
    wrapper.unmount();
  });

  it('sets aria-invalid="true" when error is boolean true (no message)', () => {
    const wrapper = mount(Select, {
      props: { options: defaultOptions, error: true },
      attachTo: document.body,
    });
    const trigger = wrapper.find('[role="combobox"]');
    expect(trigger.attributes('aria-invalid')).toBe('true');
    // Boolean-only error flags the field but does not render a message.
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    wrapper.unmount();
  });

  it('renders a role="alert" node with the error string', () => {
    const message = 'Debes seleccionar una opción';
    const wrapper = mount(Select, {
      props: { options: defaultOptions, error: message },
      attachTo: document.body,
    });
    const alert = wrapper.find('[role="alert"]');
    expect(alert.exists()).toBe(true);
    expect(alert.text()).toBe(message);
    wrapper.unmount();
  });

  it('associates the error message via aria-describedby', () => {
    const wrapper = mount(Select, {
      props: { options: defaultOptions, error: 'Falta selección' },
      attachTo: document.body,
    });
    const trigger = wrapper.find('[role="combobox"]');
    const alert = wrapper.find('[role="alert"]');
    const describedBy = trigger.attributes('aria-describedby');
    expect(describedBy).toBeDefined();
    expect(describedBy).toBe(alert.attributes('id'));
    wrapper.unmount();
  });

  it('renders the trigger as disabled when disabled prop is true', () => {
    const wrapper = mount(Select, {
      props: { options: defaultOptions, disabled: true },
      attachTo: document.body,
    });
    const trigger = wrapper.find('[role="combobox"]');
    // Reka-UI marks disabled triggers with data-disabled and/or aria-disabled
    expect(
      trigger.attributes('data-disabled') !== undefined ||
        trigger.attributes('aria-disabled') === 'true' ||
        trigger.attributes('disabled') !== undefined,
    ).toBe(true);
    wrapper.unmount();
  });

  it('does not open dropdown when disabled', async () => {
    const wrapper = mount(Select, {
      props: { options: defaultOptions, disabled: true },
      attachTo: document.body,
    });

    // Try to open via keyboard
    const trigger = wrapper.find('[role="combobox"]');
    await trigger.trigger('keydown', { key: ' ' });
    await waitForRekaUI();

    // No listbox should appear
    const listbox = document.querySelector('[role="listbox"]');
    expect(listbox).toBeNull();

    wrapper.unmount();
  });

  it('renders all options in the dropdown', async () => {
    const wrapper = mount(Select, {
      props: { options: defaultOptions, defaultOpen: true, usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const items = document.querySelectorAll('[role="option"]');
    expect(items.length).toBe(3);

    wrapper.unmount();
  });

  it('marks disabled options with data-disabled', async () => {
    const wrapper = mount(Select, {
      props: { options: optionsWithDisabled, defaultOpen: true, usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const items = document.querySelectorAll('[role="option"]');
    const upsItem = Array.from(items).find((el) =>
      el.textContent?.includes('UPS'),
    );
    expect(upsItem).toBeDefined();
    expect(upsItem?.hasAttribute('data-disabled')).toBe(true);

    wrapper.unmount();
  });

  it('applies size class to the trigger', () => {
    const wrapper = mount(Select, {
      props: { options: defaultOptions, size: 'lg' },
      attachTo: document.body,
    });
    const trigger = wrapper.find('[role="combobox"]');
    expect(trigger.classes()).toContain('select-trigger--lg');
    wrapper.unmount();
  });

  it('applies error class to the trigger', () => {
    const wrapper = mount(Select, {
      props: { options: defaultOptions, error: 'Error' },
      attachTo: document.body,
    });
    const trigger = wrapper.find('[role="combobox"]');
    expect(trigger.classes()).toContain('select-trigger--error');
    wrapper.unmount();
  });
});
