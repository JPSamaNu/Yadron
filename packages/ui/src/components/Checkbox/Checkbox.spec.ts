/**
 * Checkbox.spec.ts — exercises the public contract of `Checkbox.vue`.
 *
 * Validates: Requirements 31.1, 26.2
 *
 * Coverage (design §6.7, task 11.10 done-when):
 *   - Controlled mode: visual reflects `modelValue`, emits on change
 *   - Uncontrolled mode: `defaultChecked` seeds local state, toggles
 *     without parent wiring and without requiring `modelValue`
 *   - `indeterminate`: DOM flag + "Minus" glyph + `aria-checked="mixed"`
 *   - `disabled`: no `update:modelValue` emission on click
 *   - `error`: `aria-invalid="true"` + error message with `role="alert"`
 *   - `label`: rendered as sibling text (prop or slot)
 *   - A11y: `<label>` wraps `<input>` for implicit association;
 *     `aria-checked` reflects true/false/mixed; role=checkbox via native input
 */

import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { describe, expect, it } from 'vitest';

import Checkbox from './Checkbox.vue';

describe('Checkbox.vue', () => {
  describe('controlled mode', () => {
    it('renders the visual box as checked when modelValue=true', async () => {
      const wrapper = mount(Checkbox, { props: { modelValue: true } });
      await nextTick();

      const box = wrapper.find('.checkbox-box');
      expect(box.classes()).toContain('checkbox-box--checked');
      // Check icon (lucide) is the indicator when checked.
      expect(wrapper.find('svg.lucide-check-icon').exists()).toBe(true);
      // Native input also reports checked.
      const input = wrapper.get('input[type="checkbox"]').element as HTMLInputElement;
      expect(input.checked).toBe(true);
    });

    it('does not render the check glyph when modelValue=false', () => {
      const wrapper = mount(Checkbox, { props: { modelValue: false } });
      expect(wrapper.find('.checkbox-box').classes()).not.toContain(
        'checkbox-box--checked',
      );
      expect(wrapper.find('svg.lucide-check-icon').exists()).toBe(false);
    });

    it('emits update:modelValue when the native input changes', async () => {
      const wrapper = mount(Checkbox, { props: { modelValue: false } });
      const input = wrapper.get('input[type="checkbox"]');

      await input.setValue(true);

      const events = wrapper.emitted('update:modelValue');
      expect(events).toBeDefined();
      expect(events?.[0]).toEqual([true]);
    });
  });

  describe('uncontrolled mode', () => {
    it('renders checked when defaultChecked=true without a modelValue prop', () => {
      const wrapper = mount(Checkbox, { props: { defaultChecked: true } });

      const input = wrapper.get('input[type="checkbox"]').element as HTMLInputElement;
      expect(input.checked).toBe(true);
      expect(wrapper.find('.checkbox-box').classes()).toContain(
        'checkbox-box--checked',
      );
    });

    it('toggles its own state on click without requiring parent wiring', async () => {
      const wrapper = mount(Checkbox, { props: { defaultChecked: false } });
      const input = wrapper.get('input[type="checkbox"]');

      // Simulate a user click — the native input flips and the component
      // must own the resulting state without the parent re-passing props.
      await input.setValue(true);
      await nextTick();

      expect(wrapper.find('.checkbox-box').classes()).toContain(
        'checkbox-box--checked',
      );
      expect(
        (wrapper.get('input[type="checkbox"]').element as HTMLInputElement).checked,
      ).toBe(true);

      await input.setValue(false);
      await nextTick();

      expect(wrapper.find('.checkbox-box').classes()).not.toContain(
        'checkbox-box--checked',
      );
    });

    it('defaults to unchecked when neither modelValue nor defaultChecked is provided', () => {
      const wrapper = mount(Checkbox);
      const input = wrapper.get('input[type="checkbox"]').element as HTMLInputElement;
      expect(input.checked).toBe(false);
    });
  });

  describe('indeterminate', () => {
    it('sets the DOM indeterminate property to true', async () => {
      const wrapper = mount(Checkbox, {
        props: { indeterminate: true },
        attachTo: document.body,
      });
      await nextTick();

      const input = wrapper.get('input[type="checkbox"]').element as HTMLInputElement;
      expect(input.indeterminate).toBe(true);

      wrapper.unmount();
    });

    it('renders the Minus glyph instead of Check', async () => {
      const wrapper = mount(Checkbox, {
        props: { indeterminate: true, modelValue: true },
      });
      await nextTick();

      expect(wrapper.find('svg.lucide-minus-icon').exists()).toBe(true);
      expect(wrapper.find('svg.lucide-check-icon').exists()).toBe(false);
      expect(wrapper.find('.checkbox-box').classes()).toContain(
        'checkbox-box--indeterminate',
      );
    });

    it('reports aria-checked="mixed" while indeterminate', async () => {
      const wrapper = mount(Checkbox, {
        props: { indeterminate: true, modelValue: false },
      });
      await nextTick();

      expect(
        wrapper.get('input[type="checkbox"]').attributes('aria-checked'),
      ).toBe('mixed');
    });
  });

  describe('disabled', () => {
    it('does not emit update:modelValue when the user tries to toggle', async () => {
      const wrapper = mount(Checkbox, {
        props: { disabled: true, modelValue: false },
      });

      await wrapper.get('.checkbox').trigger('click');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it('marks the native input as disabled and applies the muted class', () => {
      const wrapper = mount(Checkbox, { props: { disabled: true } });

      expect(
        wrapper.get('input[type="checkbox"]').attributes('disabled'),
      ).toBeDefined();
      expect(wrapper.get('label.checkbox').classes()).toContain(
        'checkbox--disabled',
      );
    });
  });

  describe('error state', () => {
    it('sets aria-invalid="true" when error is a non-empty string', () => {
      const wrapper = mount(Checkbox, {
        props: { error: 'Campo requerido' },
      });

      expect(
        wrapper.get('input[type="checkbox"]').attributes('aria-invalid'),
      ).toBe('true');
    });

    it('sets aria-invalid="true" when error is boolean true', () => {
      const wrapper = mount(Checkbox, {
        props: { error: true },
      });

      expect(
        wrapper.get('input[type="checkbox"]').attributes('aria-invalid'),
      ).toBe('true');
    });

    it('does not set aria-invalid when error is false', () => {
      const wrapper = mount(Checkbox, {
        props: { error: false },
      });

      expect(
        wrapper.get('input[type="checkbox"]').attributes('aria-invalid'),
      ).toBeUndefined();
    });

    it('renders error message with role="alert" when error is a string', () => {
      const wrapper = mount(Checkbox, {
        props: { error: 'Debes aceptar los términos' },
      });

      const errorEl = wrapper.find('[role="alert"]');
      expect(errorEl.exists()).toBe(true);
      expect(errorEl.text()).toBe('Debes aceptar los términos');
    });

    it('does not render error message when error is boolean true', () => {
      const wrapper = mount(Checkbox, {
        props: { error: true },
      });

      expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    });

    it('links error message via aria-describedby', () => {
      const wrapper = mount(Checkbox, {
        props: { error: 'Error message', id: 'test-cb' },
      });

      const input = wrapper.get('input[type="checkbox"]');
      expect(input.attributes('aria-describedby')).toBe('test-cb-error');

      const errorEl = wrapper.find('[role="alert"]');
      expect(errorEl.attributes('id')).toBe('test-cb-error');
    });

    it('applies error class to the label wrapper', () => {
      const wrapper = mount(Checkbox, {
        props: { error: 'Error' },
      });

      expect(wrapper.get('label.checkbox').classes()).toContain('checkbox--error');
    });
  });

  describe('label and a11y', () => {
    it('renders the label text as a sibling when `label` is provided', () => {
      const wrapper = mount(Checkbox, {
        props: { label: 'He leído los términos' },
      });

      const labelText = wrapper.find('.checkbox-label');
      expect(labelText.exists()).toBe(true);
      expect(labelText.text()).toBe('He leído los términos');
    });

    it('renders slot content when default slot is used', () => {
      const wrapper = mount(Checkbox, {
        slots: {
          default: '<span class="custom-label">Custom label content</span>',
        },
      });

      const labelText = wrapper.find('.checkbox-label');
      expect(labelText.exists()).toBe(true);
      expect(wrapper.find('.custom-label').exists()).toBe(true);
      expect(wrapper.find('.custom-label').text()).toBe('Custom label content');
    });

    it('slot content takes precedence over label prop', () => {
      const wrapper = mount(Checkbox, {
        props: { label: 'Prop label' },
        slots: {
          default: 'Slot label',
        },
      });

      const labelText = wrapper.find('.checkbox-label');
      expect(labelText.text()).toBe('Slot label');
    });

    it('omits the label text node when no label is supplied', () => {
      const wrapper = mount(Checkbox);
      expect(wrapper.find('.checkbox-label').exists()).toBe(false);
    });

    it('wraps the input in a <label> for implicit association', () => {
      const wrapper = mount(Checkbox, { props: { label: 'Opción' } });

      const root = wrapper.find('label.checkbox');
      expect(root.exists()).toBe(true);
      // The native input must be a descendant of the <label> — that is
      // what makes the implicit for/id association work without an id.
      expect(root.element.querySelector('input[type="checkbox"]')).not.toBeNull();
    });

    it('reflects aria-checked="true" when checked and "false" when unchecked', async () => {
      const wrapper = mount(Checkbox, { props: { modelValue: false } });

      expect(
        wrapper.get('input[type="checkbox"]').attributes('aria-checked'),
      ).toBe('false');

      await wrapper.setProps({ modelValue: true });

      expect(
        wrapper.get('input[type="checkbox"]').attributes('aria-checked'),
      ).toBe('true');
    });

    it('native input has role=checkbox implicitly via type="checkbox"', () => {
      const wrapper = mount(Checkbox);
      const input = wrapper.get('input[type="checkbox"]');
      // Native checkbox inputs have implicit role=checkbox
      expect(input.element.getAttribute('type')).toBe('checkbox');
    });
  });
});
