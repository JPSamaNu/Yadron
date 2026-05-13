/**
 * Switch.spec.ts — exercises the public contract of `Switch.vue`.
 *
 * Validates: Requirements 31.1, 26.2
 *
 * Coverage (design §6.7, task 11.12 done-when):
 *   - Toggle: clicking emits `update:modelValue` with inverted value
 *   - Disabled: no emission on click, native disabled attribute present
 *   - Accessibility: role="switch", aria-checked reflects state,
 *     aria-labelledby links to label when present
 *   - Sizes: sm and md classes applied correctly
 *   - Label: rendered via prop or slot, positioned to the right
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Switch from './Switch.vue';

describe('Switch.vue', () => {
  describe('toggle behavior', () => {
    it('emits update:modelValue with true when clicked while off', async () => {
      const wrapper = mount(Switch, { props: { modelValue: false } });
      await wrapper.get('button[role="switch"]').trigger('click');

      const events = wrapper.emitted('update:modelValue');
      expect(events).toBeDefined();
      expect(events?.[0]).toEqual([true]);
    });

    it('emits update:modelValue with false when clicked while on', async () => {
      const wrapper = mount(Switch, { props: { modelValue: true } });
      await wrapper.get('button[role="switch"]').trigger('click');

      const events = wrapper.emitted('update:modelValue');
      expect(events?.[0]).toEqual([false]);
    });

    it('reflects checked visual state when modelValue is true', () => {
      const wrapper = mount(Switch, { props: { modelValue: true } });
      const track = wrapper.get('button[role="switch"]');
      expect(track.classes()).toContain('switch-track--checked');

      const thumb = wrapper.get('.switch-thumb');
      expect(thumb.classes()).toContain('switch-thumb--checked');
    });

    it('reflects unchecked visual state when modelValue is false', () => {
      const wrapper = mount(Switch, { props: { modelValue: false } });
      const track = wrapper.get('button[role="switch"]');
      expect(track.classes()).not.toContain('switch-track--checked');

      const thumb = wrapper.get('.switch-thumb');
      expect(thumb.classes()).not.toContain('switch-thumb--checked');
    });
  });

  describe('disabled state', () => {
    it('does not emit update:modelValue when clicked while disabled', async () => {
      const wrapper = mount(Switch, {
        props: { modelValue: false, disabled: true },
      });
      await wrapper.get('button[role="switch"]').trigger('click');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it('sets the native disabled attribute on the button', () => {
      const wrapper = mount(Switch, { props: { disabled: true } });
      const button = wrapper.get('button[role="switch"]');
      expect(button.attributes('disabled')).toBeDefined();
    });

    it('applies the disabled class to the wrapper', () => {
      const wrapper = mount(Switch, { props: { disabled: true } });
      expect(wrapper.get('.switch-wrapper').classes()).toContain(
        'switch-wrapper--disabled',
      );
    });
  });

  describe('accessibility', () => {
    it('has role="switch" on the button element', () => {
      const wrapper = mount(Switch);
      const button = wrapper.get('button');
      expect(button.attributes('role')).toBe('switch');
    });

    it('sets aria-checked="true" when modelValue is true', () => {
      const wrapper = mount(Switch, { props: { modelValue: true } });
      expect(
        wrapper.get('button[role="switch"]').attributes('aria-checked'),
      ).toBe('true');
    });

    it('sets aria-checked="false" when modelValue is false', () => {
      const wrapper = mount(Switch, { props: { modelValue: false } });
      expect(
        wrapper.get('button[role="switch"]').attributes('aria-checked'),
      ).toBe('false');
    });

    it('links to the label via aria-labelledby when label is provided', () => {
      const wrapper = mount(Switch, {
        props: { label: 'Dark mode', id: 'dm-switch' },
      });
      const button = wrapper.get('button[role="switch"]');
      expect(button.attributes('aria-labelledby')).toBe('dm-switch-label');

      const label = wrapper.get('.switch-label');
      expect(label.attributes('id')).toBe('dm-switch-label');
    });

    it('does not set aria-labelledby when no label is provided', () => {
      const wrapper = mount(Switch, { props: { modelValue: false } });
      const button = wrapper.get('button[role="switch"]');
      expect(button.attributes('aria-labelledby')).toBeUndefined();
    });

    it('uses type="button" to prevent form submission', () => {
      const wrapper = mount(Switch);
      expect(wrapper.get('button').attributes('type')).toBe('button');
    });
  });

  describe('sizes', () => {
    it('applies md size classes by default', () => {
      const wrapper = mount(Switch);
      expect(wrapper.get('.switch-track').classes()).toContain('switch-track--md');
      expect(wrapper.get('.switch-thumb').classes()).toContain('switch-thumb--md');
      expect(wrapper.get('.switch-wrapper').classes()).toContain('switch-wrapper--md');
    });

    it('applies sm size classes when size="sm"', () => {
      const wrapper = mount(Switch, { props: { size: 'sm' } });
      expect(wrapper.get('.switch-track').classes()).toContain('switch-track--sm');
      expect(wrapper.get('.switch-thumb').classes()).toContain('switch-thumb--sm');
      expect(wrapper.get('.switch-wrapper').classes()).toContain('switch-wrapper--sm');
    });
  });

  describe('label', () => {
    it('renders label text when label prop is provided', () => {
      const wrapper = mount(Switch, { props: { label: 'Notificaciones' } });
      const label = wrapper.find('.switch-label');
      expect(label.exists()).toBe(true);
      expect(label.text()).toBe('Notificaciones');
    });

    it('renders slot content when default slot is used', () => {
      const wrapper = mount(Switch, {
        slots: {
          default: '<span class="custom">Custom label</span>',
        },
      });
      const label = wrapper.find('.switch-label');
      expect(label.exists()).toBe(true);
      expect(wrapper.find('.custom').text()).toBe('Custom label');
    });

    it('does not render label element when no label is provided', () => {
      const wrapper = mount(Switch);
      expect(wrapper.find('.switch-label').exists()).toBe(false);
    });

    it('clicking the label toggles the switch', async () => {
      const wrapper = mount(Switch, {
        props: { modelValue: false, label: 'Toggle me' },
      });
      await wrapper.get('.switch-label').trigger('click');

      const events = wrapper.emitted('update:modelValue');
      expect(events?.[0]).toEqual([true]);
    });
  });
});
