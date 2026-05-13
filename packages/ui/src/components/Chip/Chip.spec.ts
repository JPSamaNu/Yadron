/**
 * Chip.spec.ts — exercises the public contract of `Chip.vue`.
 *
 * Covers design §6.7 (Chip — filter or selection with optional remove)
 * and task 11.16 acceptance criteria:
 *
 *   - renders slot content
 *   - variant classes (filled, outlined)
 *   - dismissible: shows × button, emits `dismiss`
 *   - selectable: renders as button with aria-pressed, emits `select`
 *   - disabled: blocks interactions
 *   - icon: renders leading Icon component
 *   - accessibility: correct role and aria attributes
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';

import Chip from './Chip.vue';

describe('Chip.vue', () => {
  describe('rendering', () => {
    it('renders default slot content', () => {
      const wrapper = mount(Chip, {
        slots: { default: 'FedEx Express' },
      });
      expect(wrapper.text()).toContain('FedEx Express');
    });

    it('renders as a <span> when not selectable', () => {
      const wrapper = mount(Chip, {
        slots: { default: 'Static' },
      });
      expect(wrapper.element.tagName).toBe('SPAN');
    });

    it('renders as a <button> when selectable', () => {
      const wrapper = mount(Chip, {
        props: { selectable: true },
        slots: { default: 'Toggle' },
      });
      expect(wrapper.element.tagName).toBe('BUTTON');
    });

    it('defaults to variant="filled"', () => {
      const wrapper = mount(Chip, { slots: { default: 'x' } });
      expect(wrapper.classes()).toContain('chip--filled');
    });

    it('applies variant="outlined" class', () => {
      const wrapper = mount(Chip, {
        props: { variant: 'outlined' },
        slots: { default: 'x' },
      });
      expect(wrapper.classes()).toContain('chip--outlined');
    });

    it('applies pill shape (radius-full via chip class)', () => {
      const wrapper = mount(Chip, { slots: { default: 'x' } });
      expect(wrapper.classes()).toContain('chip');
    });
  });

  describe('dismissible', () => {
    it('renders a dismiss button when dismissible is true', () => {
      const wrapper = mount(Chip, {
        props: { dismissible: true },
        slots: { default: 'Removable' },
      });
      const dismissBtn = wrapper.find('.chip__dismiss');
      expect(dismissBtn.exists()).toBe(true);
      expect(dismissBtn.attributes('aria-label')).toBe('Dismiss');
    });

    it('does not render dismiss button by default', () => {
      const wrapper = mount(Chip, { slots: { default: 'x' } });
      expect(wrapper.find('.chip__dismiss').exists()).toBe(false);
    });

    it('emits "dismiss" when dismiss button is clicked', async () => {
      const wrapper = mount(Chip, {
        props: { dismissible: true },
        slots: { default: 'x' },
      });
      await wrapper.find('.chip__dismiss').trigger('click');
      expect(wrapper.emitted('dismiss')).toHaveLength(1);
    });

    it('does not emit "dismiss" when disabled', async () => {
      const wrapper = mount(Chip, {
        props: { dismissible: true, disabled: true },
        slots: { default: 'x' },
      });
      // Force click even though pointer-events: none in CSS
      await wrapper.find('.chip__dismiss').trigger('click');
      expect(wrapper.emitted('dismiss')).toBeUndefined();
    });
  });

  describe('selectable', () => {
    it('sets aria-pressed="false" when not selected', () => {
      const wrapper = mount(Chip, {
        props: { selectable: true, selected: false },
        slots: { default: 'x' },
      });
      expect(wrapper.attributes('aria-pressed')).toBe('false');
    });

    it('sets aria-pressed="true" when selected', () => {
      const wrapper = mount(Chip, {
        props: { selectable: true, selected: true },
        slots: { default: 'x' },
      });
      expect(wrapper.attributes('aria-pressed')).toBe('true');
    });

    it('emits "select" with toggled value on click', async () => {
      const wrapper = mount(Chip, {
        props: { selectable: true, selected: false },
        slots: { default: 'x' },
      });
      await wrapper.trigger('click');
      expect(wrapper.emitted('select')).toHaveLength(1);
      expect(wrapper.emitted('select')![0]).toEqual([true]);
    });

    it('emits "select" with false when already selected', async () => {
      const wrapper = mount(Chip, {
        props: { selectable: true, selected: true },
        slots: { default: 'x' },
      });
      await wrapper.trigger('click');
      expect(wrapper.emitted('select')![0]).toEqual([false]);
    });

    it('does not emit "select" when disabled', async () => {
      const wrapper = mount(Chip, {
        props: { selectable: true, selected: false, disabled: true },
        slots: { default: 'x' },
      });
      await wrapper.trigger('click');
      expect(wrapper.emitted('select')).toBeUndefined();
    });

    it('applies chip--selected class when selected', () => {
      const wrapper = mount(Chip, {
        props: { selectable: true, selected: true },
        slots: { default: 'x' },
      });
      expect(wrapper.classes()).toContain('chip--selected');
    });
  });

  describe('disabled', () => {
    it('applies chip--disabled class', () => {
      const wrapper = mount(Chip, {
        props: { disabled: true },
        slots: { default: 'x' },
      });
      expect(wrapper.classes()).toContain('chip--disabled');
    });

    it('sets disabled attribute on selectable button', () => {
      const wrapper = mount(Chip, {
        props: { selectable: true, disabled: true },
        slots: { default: 'x' },
      });
      expect(wrapper.attributes('disabled')).toBeDefined();
    });

    it('sets disabled on dismiss button when chip is disabled', () => {
      const wrapper = mount(Chip, {
        props: { dismissible: true, disabled: true },
        slots: { default: 'x' },
      });
      const dismissBtn = wrapper.find('.chip__dismiss');
      expect(dismissBtn.attributes('disabled')).toBeDefined();
    });
  });

  describe('icon', () => {
    it('renders a leading Icon when icon prop is provided', () => {
      const wrapper = mount(Chip, {
        props: { icon: 'Truck' },
        slots: { default: 'FedEx' },
      });
      const iconEl = wrapper.find('.chip__icon');
      expect(iconEl.exists()).toBe(true);
      expect(iconEl.attributes('aria-hidden')).toBe('true');
    });

    it('does not render Icon when icon prop is not provided', () => {
      const wrapper = mount(Chip, {
        slots: { default: 'x' },
      });
      expect(wrapper.find('.chip__icon').exists()).toBe(false);
    });
  });

  describe('accessibility', () => {
    it('non-interactive chip has no button role', () => {
      const wrapper = mount(Chip, {
        slots: { default: 'Static' },
      });
      expect(wrapper.element.tagName).toBe('SPAN');
      expect(wrapper.attributes('aria-pressed')).toBeUndefined();
    });

    it('selectable chip has type="button"', () => {
      const wrapper = mount(Chip, {
        props: { selectable: true },
        slots: { default: 'x' },
      });
      expect(wrapper.attributes('type')).toBe('button');
    });

    it('dismiss button does not propagate click to parent', async () => {
      const wrapper = mount(Chip, {
        props: { selectable: true, selected: false, dismissible: true },
        slots: { default: 'x' },
      });
      await wrapper.find('.chip__dismiss').trigger('click');
      // Should emit dismiss but NOT select
      expect(wrapper.emitted('dismiss')).toHaveLength(1);
      expect(wrapper.emitted('select')).toBeUndefined();
    });
  });
});
