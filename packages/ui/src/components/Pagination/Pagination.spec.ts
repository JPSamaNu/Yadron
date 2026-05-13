/**
 * Pagination.spec.ts — exercises the public contract of `Pagination.vue`.
 *
 * Covers:
 *  - Page change emissions via v-model
 *  - Disabled prev/next buttons on first/last page
 *  - Ellipsis rendering for truncated ranges
 *  - Accessibility: nav landmark, aria-label, aria-current
 */

import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import Pagination from './Pagination.vue';

describe('Pagination.vue', () => {
  describe('rendering', () => {
    it('renders a nav element with aria-label="Pagination"', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 1 },
      });
      const nav = wrapper.find('nav');
      expect(nav.exists()).toBe(true);
      expect(nav.attributes('aria-label')).toBe('Pagination');
    });

    it('renders all page buttons when totalPages is small (no ellipsis)', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      for (let i = 1; i <= 5; i++) {
        expect(
          wrapper.find(`[data-testid="y-pagination-page-${i}"]`).exists(),
        ).toBe(true);
      }
      expect(
        wrapper.find('[data-testid="y-pagination-ellipsis"]').exists(),
      ).toBe(false);
    });

    it('renders ellipsis when totalPages is large', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 20, modelValue: 10, siblingCount: 1 },
      });
      const ellipses = wrapper.findAll('[data-testid="y-pagination-ellipsis"]');
      expect(ellipses.length).toBeGreaterThanOrEqual(1);
    });

    it('always shows first and last page buttons', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 20, modelValue: 10, siblingCount: 1 },
      });
      expect(
        wrapper.find('[data-testid="y-pagination-page-1"]').exists(),
      ).toBe(true);
      expect(
        wrapper.find('[data-testid="y-pagination-page-20"]').exists(),
      ).toBe(true);
    });
  });

  describe('current page indicator', () => {
    it('marks the current page button with aria-current="page"', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      const currentBtn = wrapper.find('[data-testid="y-pagination-page-3"]');
      expect(currentBtn.attributes('aria-current')).toBe('page');
    });

    it('does not set aria-current on non-active page buttons', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      const otherBtn = wrapper.find('[data-testid="y-pagination-page-2"]');
      expect(otherBtn.attributes('aria-current')).toBeUndefined();
    });

    it('applies the active class to the current page button', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      const currentBtn = wrapper.find('[data-testid="y-pagination-page-3"]');
      expect(currentBtn.classes()).toContain('y-pagination__btn--active');
    });
  });

  describe('previous/next buttons', () => {
    it('disables the previous button on the first page', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 1 },
      });
      const prev = wrapper.find('[data-testid="y-pagination-prev"]');
      expect(prev.attributes('disabled')).toBeDefined();
      expect(prev.attributes('aria-disabled')).toBe('true');
    });

    it('disables the next button on the last page', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 5 },
      });
      const next = wrapper.find('[data-testid="y-pagination-next"]');
      expect(next.attributes('disabled')).toBeDefined();
      expect(next.attributes('aria-disabled')).toBe('true');
    });

    it('enables the previous button when not on the first page', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      const prev = wrapper.find('[data-testid="y-pagination-prev"]');
      expect(prev.attributes('disabled')).toBeUndefined();
    });

    it('enables the next button when not on the last page', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      const next = wrapper.find('[data-testid="y-pagination-next"]');
      expect(next.attributes('disabled')).toBeUndefined();
    });

    it('has aria-label on prev and next buttons', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      expect(
        wrapper.find('[data-testid="y-pagination-prev"]').attributes('aria-label'),
      ).toBe('Previous page');
      expect(
        wrapper.find('[data-testid="y-pagination-next"]').attributes('aria-label'),
      ).toBe('Next page');
    });
  });

  describe('page change events', () => {
    it('emits update:modelValue when a page button is clicked', async () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      await wrapper.find('[data-testid="y-pagination-page-4"]').trigger('click');

      const emitted = wrapper.emitted('update:modelValue');
      expect(emitted).toBeDefined();
      expect(emitted![0]).toEqual([4]);
    });

    it('emits update:modelValue with page - 1 when prev is clicked', async () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      await wrapper.find('[data-testid="y-pagination-prev"]').trigger('click');

      const emitted = wrapper.emitted('update:modelValue');
      expect(emitted).toBeDefined();
      expect(emitted![0]).toEqual([2]);
    });

    it('emits update:modelValue with page + 1 when next is clicked', async () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      await wrapper.find('[data-testid="y-pagination-next"]').trigger('click');

      const emitted = wrapper.emitted('update:modelValue');
      expect(emitted).toBeDefined();
      expect(emitted![0]).toEqual([4]);
    });

    it('does NOT emit when clicking the current page', async () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 3 },
      });
      await wrapper.find('[data-testid="y-pagination-page-3"]').trigger('click');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it('does NOT emit when prev is clicked on first page', async () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 1 },
      });
      await wrapper.find('[data-testid="y-pagination-prev"]').trigger('click');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });

    it('does NOT emit when next is clicked on last page', async () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 5, modelValue: 5 },
      });
      await wrapper.find('[data-testid="y-pagination-next"]').trigger('click');

      expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    });
  });

  describe('ellipsis logic', () => {
    it('shows left ellipsis when current page is far from start', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 20, modelValue: 15, siblingCount: 1 },
      });
      // First page visible, then ellipsis
      expect(
        wrapper.find('[data-testid="y-pagination-page-1"]').exists(),
      ).toBe(true);
      const ellipses = wrapper.findAll('[data-testid="y-pagination-ellipsis"]');
      expect(ellipses.length).toBeGreaterThanOrEqual(1);
    });

    it('shows right ellipsis when current page is far from end', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 20, modelValue: 5, siblingCount: 1 },
      });
      // Last page visible, with ellipsis before it
      expect(
        wrapper.find('[data-testid="y-pagination-page-20"]').exists(),
      ).toBe(true);
      const ellipses = wrapper.findAll('[data-testid="y-pagination-ellipsis"]');
      expect(ellipses.length).toBeGreaterThanOrEqual(1);
    });

    it('shows both ellipses when current page is in the middle', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 20, modelValue: 10, siblingCount: 1 },
      });
      const ellipses = wrapper.findAll('[data-testid="y-pagination-ellipsis"]');
      expect(ellipses.length).toBe(2);
    });

    it('shows no ellipsis when siblingCount covers all pages', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 7, modelValue: 4, siblingCount: 3 },
      });
      expect(
        wrapper.find('[data-testid="y-pagination-ellipsis"]').exists(),
      ).toBe(false);
    });
  });

  describe('siblingCount prop', () => {
    it('shows more sibling pages with higher siblingCount', () => {
      const wrapper = mount(Pagination, {
        props: { totalPages: 20, modelValue: 10, siblingCount: 2 },
      });
      // Pages 8, 9, 10, 11, 12 should all be visible
      for (let i = 8; i <= 12; i++) {
        expect(
          wrapper.find(`[data-testid="y-pagination-page-${i}"]`).exists(),
        ).toBe(true);
      }
    });
  });
});
