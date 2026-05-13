/**
 * Progress.spec.ts — exercises the public contract of `Progress.vue`.
 *
 * Covers requirement 31.1 (MVP component vocabulary) and design §6.7.
 *
 *   - role="progressbar" with correct ARIA attributes
 *   - value clamping (below 0, above max)
 *   - indeterminate mode (no value → no aria-valuenow, animated class)
 *   - variant applies correct modifier class
 *   - size applies correct modifier class
 *   - label renders percentage text in determinate mode
 *   - label is omitted in indeterminate mode
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Progress from './Progress.vue';

import type { ProgressSize, ProgressVariant } from './types.js';

const ALL_VARIANTS: readonly ProgressVariant[] = [
  'default',
  'success',
  'warning',
  'error',
] as const;

const ALL_SIZES: readonly ProgressSize[] = ['sm', 'md', 'lg'] as const;

describe('Progress.vue', () => {
  describe('accessibility', () => {
    it('renders role="progressbar" on the track element', () => {
      const wrapper = mount(Progress, { props: { value: 50 } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.exists()).toBe(true);
    });

    it('sets aria-valuenow to the clamped percentage in determinate mode', () => {
      const wrapper = mount(Progress, { props: { value: 45 } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.attributes('aria-valuenow')).toBe('45');
    });

    it('sets aria-valuemin="0" and aria-valuemax="100"', () => {
      const wrapper = mount(Progress, { props: { value: 30 } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.attributes('aria-valuemin')).toBe('0');
      expect(bar.attributes('aria-valuemax')).toBe('100');
    });

    it('omits aria-valuenow in indeterminate mode', () => {
      const wrapper = mount(Progress);
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.attributes('aria-valuenow')).toBeUndefined();
    });
  });

  describe('value clamping', () => {
    it('clamps value below 0 to 0%', () => {
      const wrapper = mount(Progress, { props: { value: -10 } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.attributes('aria-valuenow')).toBe('0');
    });

    it('clamps value above max to 100%', () => {
      const wrapper = mount(Progress, { props: { value: 150, max: 100 } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.attributes('aria-valuenow')).toBe('100');
    });

    it('computes percentage relative to custom max', () => {
      const wrapper = mount(Progress, { props: { value: 25, max: 50 } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.attributes('aria-valuenow')).toBe('50');
    });

    it('handles max of 0 gracefully (treats as 100)', () => {
      const wrapper = mount(Progress, { props: { value: 50, max: 0 } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.attributes('aria-valuenow')).toBe('50');
    });
  });

  describe('indeterminate mode', () => {
    it('enters indeterminate mode when value is undefined', () => {
      const wrapper = mount(Progress);
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.classes()).toContain('progress--indeterminate');
    });

    it('enters indeterminate mode when value is null', () => {
      const wrapper = mount(Progress, { props: { value: null } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.classes()).toContain('progress--indeterminate');
    });

    it('does not have indeterminate class when value is provided', () => {
      const wrapper = mount(Progress, { props: { value: 50 } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.classes()).not.toContain('progress--indeterminate');
    });
  });

  describe('variants', () => {
    it('defaults to variant="default"', () => {
      const wrapper = mount(Progress, { props: { value: 50 } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.classes()).toContain('progress--default');
    });

    it.each(ALL_VARIANTS)('applies the variant modifier class for "%s"', (variant) => {
      const wrapper = mount(Progress, { props: { value: 50, variant } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.classes()).toContain(`progress--${variant}`);
    });
  });

  describe('sizes', () => {
    it('defaults to size="md"', () => {
      const wrapper = mount(Progress, { props: { value: 50 } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.classes()).toContain('progress--size-md');
    });

    it.each(ALL_SIZES)('applies the size modifier class for "%s"', (size) => {
      const wrapper = mount(Progress, { props: { value: 50, size } });
      const bar = wrapper.find('[role="progressbar"]');
      expect(bar.classes()).toContain(`progress--size-${size}`);
    });
  });

  describe('label', () => {
    it('does not render label by default', () => {
      const wrapper = mount(Progress, { props: { value: 50 } });
      expect(wrapper.find('.progress-label').exists()).toBe(false);
    });

    it('renders percentage label when label prop is true', () => {
      const wrapper = mount(Progress, { props: { value: 45, label: true } });
      const label = wrapper.find('.progress-label');
      expect(label.exists()).toBe(true);
      expect(label.text()).toBe('45%');
    });

    it('does not render label in indeterminate mode even when label is true', () => {
      const wrapper = mount(Progress, { props: { label: true } });
      expect(wrapper.find('.progress-label').exists()).toBe(false);
    });

    it('shows 100% when value equals max', () => {
      const wrapper = mount(Progress, { props: { value: 100, label: true } });
      expect(wrapper.find('.progress-label').text()).toBe('100%');
    });

    it('shows 0% when value is 0', () => {
      const wrapper = mount(Progress, { props: { value: 0, label: true } });
      expect(wrapper.find('.progress-label').text()).toBe('0%');
    });
  });

  describe('rendering', () => {
    it('renders a fill element inside the track', () => {
      const wrapper = mount(Progress, { props: { value: 50 } });
      const fill = wrapper.find('.progress-fill');
      expect(fill.exists()).toBe(true);
    });

    it.each(ALL_VARIANTS)('mounts variant "%s" without errors', (variant) => {
      expect(() =>
        mount(Progress, { props: { value: 50, variant } }),
      ).not.toThrow();
    });
  });
});
