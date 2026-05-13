/**
 * Radio.spec.ts — exercises the public contract of Radio.vue and RadioGroup.vue.
 *
 * Validates: Requirements 31.1, 26.2
 *
 * Coverage (design §6.7, task 11.11 done-when):
 *   - Selection: clicking a radio emits its value
 *   - Group behavior: RadioGroup provides shared name and v-model
 *   - Disabled: no emission on click, native input disabled
 *   - Error: aria-invalid="true" + error message with role="alert"
 *   - Label: rendered as sibling text (prop or slot)
 *   - A11y: <label> wraps <input> for implicit association;
 *     native radio semantics; aria-describedby for errors
 */

import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { describe, expect, it } from 'vitest';

import Radio from './Radio.vue';
import RadioGroup from './RadioGroup.vue';

describe('Radio.vue', () => {
  describe('selection', () => {
    it('renders as checked when modelValue matches value', () => {
      const wrapper = mount(Radio, {
        props: { modelValue: 'a', value: 'a', name: 'test' },
      });

      const input = wrapper.get('input[type="radio"]').element as HTMLInputElement;
      expect(input.checked).toBe(true);
      expect(wrapper.find('.radio-circle').classes()).toContain('radio-circle--checked');
      expect(wrapper.find('.radio-dot').exists()).toBe(true);
    });

    it('renders as unchecked when modelValue does not match value', () => {
      const wrapper = mount(Radio, {
        props: { modelValue: 'b', value: 'a', name: 'test' },
      });

      const input = wrapper.get('input[type="radio"]').element as HTMLInputElement;
      expect(input.checked).toBe(false);
      expect(wrapper.find('.radio-circle').classes()).not.toContain('radio-circle--checked');
      expect(wrapper.find('.radio-dot').exists()).toBe(false);
    });

    it('emits update:modelValue with its value when changed', async () => {
      const wrapper = mount(Radio, {
        props: { modelValue: 'b', value: 'a', name: 'test' },
      });

      await wrapper.get('input[type="radio"]').trigger('change');

      const events = wrapper.emitted('update:modelValue');
      expect(events).toBeDefined();
      expect(events?.[0]).toEqual(['a']);
    });
  });

  describe('disabled', () => {
    it('does not emit update:modelValue when disabled', async () => {
      const wrapper = mount(Radio, {
        props: { disabled: true, value: 'a', name: 'test' },
      });

      await wrapper.get('input[type="radio"]').trigger('change');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it('marks the native input as disabled and applies the muted class', () => {
      const wrapper = mount(Radio, {
        props: { disabled: true, value: 'a', name: 'test' },
      });

      expect(
        wrapper.get('input[type="radio"]').attributes('disabled'),
      ).toBeDefined();
      expect(wrapper.get('label.radio').classes()).toContain('radio--disabled');
    });
  });

  describe('error state', () => {
    it('sets aria-invalid="true" when error is a non-empty string', () => {
      const wrapper = mount(Radio, {
        props: { error: 'Campo requerido', value: 'a', name: 'test' },
      });

      expect(
        wrapper.get('input[type="radio"]').attributes('aria-invalid'),
      ).toBe('true');
    });

    it('sets aria-invalid="true" when error is boolean true', () => {
      const wrapper = mount(Radio, {
        props: { error: true, value: 'a', name: 'test' },
      });

      expect(
        wrapper.get('input[type="radio"]').attributes('aria-invalid'),
      ).toBe('true');
    });

    it('does not set aria-invalid when error is false', () => {
      const wrapper = mount(Radio, {
        props: { error: false, value: 'a', name: 'test' },
      });

      expect(
        wrapper.get('input[type="radio"]').attributes('aria-invalid'),
      ).toBeUndefined();
    });

    it('renders error message with role="alert" when error is a string', () => {
      const wrapper = mount(Radio, {
        props: { error: 'Selecciona una opción', value: 'a', name: 'test' },
      });

      const errorEl = wrapper.find('[role="alert"]');
      expect(errorEl.exists()).toBe(true);
      expect(errorEl.text()).toBe('Selecciona una opción');
    });

    it('does not render error message when error is boolean true', () => {
      const wrapper = mount(Radio, {
        props: { error: true, value: 'a', name: 'test' },
      });

      expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    });

    it('links error message via aria-describedby', () => {
      const wrapper = mount(Radio, {
        props: { error: 'Error message', value: 'a', name: 'test', id: 'test-radio' },
      });

      const input = wrapper.get('input[type="radio"]');
      expect(input.attributes('aria-describedby')).toBe('test-radio-error');

      const errorEl = wrapper.find('[role="alert"]');
      expect(errorEl.attributes('id')).toBe('test-radio-error');
    });

    it('applies error class to the label wrapper', () => {
      const wrapper = mount(Radio, {
        props: { error: 'Error', value: 'a', name: 'test' },
      });

      expect(wrapper.get('label.radio').classes()).toContain('radio--error');
    });
  });

  describe('label and a11y', () => {
    it('renders the label text when label prop is provided', () => {
      const wrapper = mount(Radio, {
        props: { label: 'Envío estándar', value: 'a', name: 'test' },
      });

      const labelText = wrapper.find('.radio-label');
      expect(labelText.exists()).toBe(true);
      expect(labelText.text()).toBe('Envío estándar');
    });

    it('renders slot content when default slot is used', () => {
      const wrapper = mount(Radio, {
        props: { value: 'a', name: 'test' },
        slots: {
          default: '<span class="custom-label">Custom content</span>',
        },
      });

      const labelText = wrapper.find('.radio-label');
      expect(labelText.exists()).toBe(true);
      expect(wrapper.find('.custom-label').exists()).toBe(true);
    });

    it('omits the label text node when no label is supplied', () => {
      const wrapper = mount(Radio, {
        props: { value: 'a', name: 'test' },
      });

      expect(wrapper.find('.radio-label').exists()).toBe(false);
    });

    it('wraps the input in a <label> for implicit association', () => {
      const wrapper = mount(Radio, {
        props: { label: 'Opción', value: 'a', name: 'test' },
      });

      const root = wrapper.find('label.radio');
      expect(root.exists()).toBe(true);
      expect(root.element.querySelector('input[type="radio"]')).not.toBeNull();
    });

    it('sets the name attribute on the native input', () => {
      const wrapper = mount(Radio, {
        props: { value: 'a', name: 'shipping' },
      });

      expect(wrapper.get('input[type="radio"]').attributes('name')).toBe('shipping');
    });
  });
});

describe('RadioGroup.vue', () => {
  function mountGroup(props: Record<string, unknown> = {}) {
    return mount(RadioGroup, {
      props: {
        name: 'test-group',
        modelValue: undefined,
        ...props,
      },
      slots: {
        default: `
          <Radio value="a" label="Option A" />
          <Radio value="b" label="Option B" />
          <Radio value="c" label="Option C" />
        `,
      },
      global: {
        components: { Radio },
      },
    });
  }

  describe('group behavior', () => {
    it('renders a fieldset with role="radiogroup"', () => {
      const wrapper = mountGroup();
      const fieldset = wrapper.find('fieldset');
      expect(fieldset.exists()).toBe(true);
      expect(fieldset.attributes('role')).toBe('radiogroup');
    });

    it('renders legend when legend prop is provided', () => {
      const wrapper = mountGroup({ legend: 'Tipo de envío' });
      const legend = wrapper.find('legend');
      expect(legend.exists()).toBe(true);
      expect(legend.text()).toBe('Tipo de envío');
    });

    it('provides name to child radios', () => {
      const wrapper = mountGroup({ name: 'shipping' });
      const inputs = wrapper.findAll('input[type="radio"]');
      inputs.forEach((input) => {
        expect(input.attributes('name')).toBe('shipping');
      });
    });

    it('checks the radio matching modelValue', () => {
      const wrapper = mountGroup({ modelValue: 'b' });
      const inputs = wrapper.findAll('input[type="radio"]');

      expect((inputs[0].element as HTMLInputElement).checked).toBe(false);
      expect((inputs[1].element as HTMLInputElement).checked).toBe(true);
      expect((inputs[2].element as HTMLInputElement).checked).toBe(false);
    });

    it('emits update:modelValue when a child radio is selected', async () => {
      const wrapper = mountGroup({ modelValue: 'a' });
      const inputs = wrapper.findAll('input[type="radio"]');

      await inputs[1].trigger('change');

      const events = wrapper.emitted('update:modelValue');
      expect(events).toBeDefined();
      expect(events?.[0]).toEqual(['b']);
    });

    it('updates checked state when modelValue prop changes', async () => {
      const wrapper = mountGroup({ modelValue: 'a' });

      await wrapper.setProps({ modelValue: 'c' });
      await nextTick();

      const inputs = wrapper.findAll('input[type="radio"]');
      expect((inputs[0].element as HTMLInputElement).checked).toBe(false);
      expect((inputs[2].element as HTMLInputElement).checked).toBe(true);
    });
  });

  describe('group disabled', () => {
    it('disables all child radios when group is disabled', () => {
      const wrapper = mountGroup({ disabled: true });
      const inputs = wrapper.findAll('input[type="radio"]');

      inputs.forEach((input) => {
        expect(input.attributes('disabled')).toBeDefined();
      });
    });

    it('does not emit when a disabled group radio is triggered', async () => {
      const wrapper = mountGroup({ disabled: true });
      const inputs = wrapper.findAll('input[type="radio"]');

      await inputs[0].trigger('change');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });
  });

  describe('group error', () => {
    it('renders group error message with role="alert"', () => {
      const wrapper = mountGroup({ error: 'Selecciona una opción' });

      const errorEl = wrapper.find('[role="alert"]');
      expect(errorEl.exists()).toBe(true);
      expect(errorEl.text()).toBe('Selecciona una opción');
    });

    it('sets aria-invalid on the fieldset when error is truthy', () => {
      const wrapper = mountGroup({ error: 'Error' });

      expect(wrapper.find('fieldset').attributes('aria-invalid')).toBe('true');
    });

    it('does not set aria-invalid on fieldset when no error', () => {
      const wrapper = mountGroup();

      expect(wrapper.find('fieldset').attributes('aria-invalid')).toBeUndefined();
    });
  });
});
