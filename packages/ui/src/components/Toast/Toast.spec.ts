/**
 * Toast.spec.ts — exercises the public contract of Toast.vue and useToast.
 *
 * Covers requirement 31.1 (MVP component vocabulary) and design §6.7.
 *
 *   - renders title and description
 *   - variant applies correct modifier class and icon
 *   - close button emits close event
 *   - auto-dismiss fires after the configured duration
 *   - timer pauses on hover and resumes on mouse leave
 *   - action button emits action event
 *   - useToast composable manages toast state
 */

import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Toast from './Toast.vue';
import { useToast } from './useToast.js';

import type { ToastVariant } from './types.js';

const ALL_VARIANTS: readonly ToastVariant[] = ['info', 'success', 'warning', 'error'] as const;

describe('Toast.vue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders title text', () => {
    const wrapper = mount(Toast, {
      props: { id: 'test-1', title: 'Guía creada' },
    });
    expect(wrapper.find('.toast-title').text()).toBe('Guía creada');
  });

  it('renders description when provided', () => {
    const wrapper = mount(Toast, {
      props: { id: 'test-2', title: 'Título', description: 'Descripción detallada' },
    });
    expect(wrapper.find('.toast-description').text()).toBe('Descripción detallada');
  });

  it('does not render description when not provided', () => {
    const wrapper = mount(Toast, {
      props: { id: 'test-3', title: 'Solo título' },
    });
    expect(wrapper.find('.toast-description').exists()).toBe(false);
  });

  it.each(ALL_VARIANTS)('applies the variant modifier class for "%s"', (variant) => {
    const wrapper = mount(Toast, {
      props: { id: `test-${variant}`, title: 'Test', variant },
    });
    expect(wrapper.classes()).toContain(`toast--${variant}`);
  });

  it('defaults to variant="info"', () => {
    const wrapper = mount(Toast, {
      props: { id: 'test-default', title: 'Test' },
    });
    expect(wrapper.classes()).toContain('toast--info');
  });

  it('has role="alert" for accessibility', () => {
    const wrapper = mount(Toast, {
      props: { id: 'test-a11y', title: 'Test' },
    });
    expect(wrapper.attributes('role')).toBe('alert');
  });

  it('has aria-live="assertive"', () => {
    const wrapper = mount(Toast, {
      props: { id: 'test-aria', title: 'Test' },
    });
    expect(wrapper.attributes('aria-live')).toBe('assertive');
  });

  describe('close button', () => {
    it('renders a close button with accessible label', () => {
      const wrapper = mount(Toast, {
        props: { id: 'test-close', title: 'Test' },
      });
      const closeBtn = wrapper.find('.toast-close');
      expect(closeBtn.exists()).toBe(true);
      expect(closeBtn.attributes('aria-label')).toBe('Cerrar notificación');
    });

    it('emits close event with id when close button is clicked', async () => {
      const wrapper = mount(Toast, {
        props: { id: 'test-close-emit', title: 'Test', duration: 0 },
      });
      await wrapper.find('.toast-close').trigger('click');
      // Allow the exit animation timeout
      vi.advanceTimersByTime(200);
      expect(wrapper.emitted('close')).toBeTruthy();
      expect(wrapper.emitted('close')![0]).toEqual(['test-close-emit']);
    });
  });

  describe('auto-dismiss', () => {
    it('emits close after the default duration (4s for info)', async () => {
      const wrapper = mount(Toast, {
        props: { id: 'test-auto', title: 'Test', variant: 'info', duration: 4000 },
      });
      // Advance past the animation frame
      vi.advanceTimersByTime(0);

      // Not yet dismissed
      expect(wrapper.emitted('close')).toBeFalsy();

      // Advance to just before dismiss
      vi.advanceTimersByTime(3999);
      expect(wrapper.emitted('close')).toBeFalsy();

      // Advance past dismiss time
      vi.advanceTimersByTime(1);
      // Allow exit animation
      vi.advanceTimersByTime(200);
      expect(wrapper.emitted('close')).toBeTruthy();
      expect(wrapper.emitted('close')![0]).toEqual(['test-auto']);
    });

    it('does not auto-dismiss when duration is 0', () => {
      const wrapper = mount(Toast, {
        props: { id: 'test-persistent', title: 'Test', duration: 0 },
      });
      vi.advanceTimersByTime(10000);
      expect(wrapper.emitted('close')).toBeFalsy();
    });
  });

  describe('pause on hover', () => {
    it('pauses the timer on mouseenter and resumes on mouseleave', async () => {
      const wrapper = mount(Toast, {
        props: { id: 'test-pause', title: 'Test', duration: 4000 },
      });
      vi.advanceTimersByTime(0);

      // Advance 2 seconds
      vi.advanceTimersByTime(2000);
      expect(wrapper.emitted('close')).toBeFalsy();

      // Hover — pause the timer
      await wrapper.trigger('mouseenter');

      // Advance 5 more seconds while hovered — should NOT dismiss
      vi.advanceTimersByTime(5000);
      expect(wrapper.emitted('close')).toBeFalsy();

      // Leave — resume the timer (2s remaining)
      await wrapper.trigger('mouseleave');

      // Advance 1.9s — still not dismissed
      vi.advanceTimersByTime(1999);
      expect(wrapper.emitted('close')).toBeFalsy();

      // Advance past remaining time
      vi.advanceTimersByTime(1);
      // Allow exit animation
      vi.advanceTimersByTime(200);
      expect(wrapper.emitted('close')).toBeTruthy();
    });
  });

  describe('action button', () => {
    it('renders action button when actionLabel is provided', () => {
      const wrapper = mount(Toast, {
        props: { id: 'test-action', title: 'Test', actionLabel: 'Reintentar', duration: 0 },
      });
      const actionBtn = wrapper.find('.toast-action');
      expect(actionBtn.exists()).toBe(true);
      expect(actionBtn.text()).toBe('Reintentar');
    });

    it('does not render action button when actionLabel is not provided', () => {
      const wrapper = mount(Toast, {
        props: { id: 'test-no-action', title: 'Test', duration: 0 },
      });
      expect(wrapper.find('.toast-action').exists()).toBe(false);
    });

    it('emits action event with id when action button is clicked', async () => {
      const wrapper = mount(Toast, {
        props: { id: 'test-action-emit', title: 'Test', actionLabel: 'Retry', duration: 0 },
      });
      await wrapper.find('.toast-action').trigger('click');
      expect(wrapper.emitted('action')).toBeTruthy();
      expect(wrapper.emitted('action')![0]).toEqual(['test-action-emit']);
    });
  });

  describe('slide-in animation', () => {
    it('starts without the visible class and adds it after mount', async () => {
      const wrapper = mount(Toast, {
        props: { id: 'test-anim', title: 'Test', duration: 0 },
      });
      // Before the setTimeout(0) fires, not visible
      expect(wrapper.classes()).not.toContain('toast--visible');

      // Advance timers to trigger the setTimeout(0) callback
      vi.advanceTimersByTime(0);
      await wrapper.vm.$nextTick();
      expect(wrapper.classes()).toContain('toast--visible');
    });
  });
});

describe('useToast composable', () => {
  afterEach(() => {
    // Clean up shared state between tests
    const { dismissAll } = useToast();
    dismissAll();
  });

  it('starts with an empty toasts array', () => {
    const { toasts } = useToast();
    expect(toasts.value).toHaveLength(0);
  });

  it('show() adds a toast to the list', () => {
    const { toasts, show } = useToast();
    show({ title: 'Hello' });
    expect(toasts.value).toHaveLength(1);
    expect(toasts.value[0].title).toBe('Hello');
  });

  it('show() returns a unique id', () => {
    const { show } = useToast();
    const id1 = show({ title: 'First' });
    const id2 = show({ title: 'Second' });
    expect(id1).not.toBe(id2);
    expect(id1).toMatch(/^toast-/);
  });

  it('show() defaults variant to info', () => {
    const { toasts, show } = useToast();
    show({ title: 'Test' });
    expect(toasts.value[0].variant).toBe('info');
  });

  it('show() uses 4000ms default duration for non-error variants', () => {
    const { toasts, show } = useToast();
    show({ title: 'Test', variant: 'success' });
    expect(toasts.value[0].duration).toBe(4000);
  });

  it('show() uses 8000ms default duration for error variant', () => {
    const { toasts, show } = useToast();
    show({ title: 'Error', variant: 'error' });
    expect(toasts.value[0].duration).toBe(8000);
  });

  it('show() respects custom duration', () => {
    const { toasts, show } = useToast();
    show({ title: 'Custom', duration: 10000 });
    expect(toasts.value[0].duration).toBe(10000);
  });

  it('dismiss() removes a toast by id', () => {
    const { toasts, show, dismiss } = useToast();
    const id = show({ title: 'To remove' });
    expect(toasts.value).toHaveLength(1);
    dismiss(id);
    expect(toasts.value).toHaveLength(0);
  });

  it('dismissAll() clears all toasts', () => {
    const { toasts, show, dismissAll } = useToast();
    show({ title: 'One' });
    show({ title: 'Two' });
    show({ title: 'Three' });
    expect(toasts.value).toHaveLength(3);
    dismissAll();
    expect(toasts.value).toHaveLength(0);
  });

  it('limits visible toasts to 5', () => {
    const { toasts, show } = useToast();
    for (let i = 0; i < 7; i++) {
      show({ title: `Toast ${i}` });
    }
    expect(toasts.value).toHaveLength(5);
    // Should keep the most recent 5
    expect(toasts.value[0].title).toBe('Toast 2');
    expect(toasts.value[4].title).toBe('Toast 6');
  });
});
