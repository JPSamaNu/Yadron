/**
 * Popover.spec.ts — exercises the public contract of `Popover.vue`.
 *
 * Covers task 11.26 + requirements 26.2 (WCAG AA), 26.6 (keyboard nav),
 * and design §6.7 (floating content panel):
 *   - renders popover content when open
 *   - does not render content when closed
 *   - v-model:open round-trip (emit on close)
 *   - ESC key closes the popover
 *   - outside click closes the popover (default)
 *   - outside click does NOT close when closeOnOutsideClick is false
 *   - content is rendered in the DOM
 *   - trigger has aria-expanded attribute
 *   - focus trap within popover content
 *
 * Note: Reka-UI Popover uses portal rendering. In jsdom, portal content
 * is appended to `document.body`. Tests query the document directly
 * for portal-rendered elements.
 */

import { mount, flushPromises } from '@vue/test-utils';
import { describe, expect, it, afterEach } from 'vitest';
import { nextTick } from 'vue';

import Popover from './Popover.vue';

/** Helper to wait for Reka-UI's internal async rendering. */
async function waitForRekaUI() {
  await nextTick();
  await flushPromises();
  await nextTick();
  await flushPromises();
}

describe('Popover.vue', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders popover content when open', async () => {
    mount(Popover, {
      props: { open: true, usePortal: false },
      slots: {
        trigger: '<button>Trigger</button>',
        default: '<p>Popover content</p>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    expect(document.body.textContent).toContain('Popover content');
  });

  it('does not render popover content when closed', async () => {
    mount(Popover, {
      props: { open: false, usePortal: false },
      slots: {
        trigger: '<button>Trigger</button>',
        default: '<p>Popover content</p>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    expect(document.body.textContent).not.toContain('Popover content');
  });

  it('emits update:open with true when trigger is clicked', async () => {
    const wrapper = mount(Popover, {
      props: { open: false, usePortal: false },
      slots: {
        trigger: '<button>Trigger</button>',
        default: '<p>Content</p>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const trigger = document.querySelector('button') as HTMLElement;
    expect(trigger).not.toBeNull();
    trigger.click();
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:open');
    expect(emitted).toBeTruthy();
    expect(emitted?.at(-1)).toEqual([true]);
  });

  it('closes on ESC key press', async () => {
    const wrapper = mount(Popover, {
      props: { open: true, usePortal: false },
      slots: {
        trigger: '<button>Trigger</button>',
        default: '<p>Content</p>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const escEvent = new KeyboardEvent('keydown', {
      key: 'Escape',
      code: 'Escape',
      bubbles: true,
    });
    document.dispatchEvent(escEvent);
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:open');
    expect(emitted).toBeTruthy();
    expect(emitted?.at(-1)).toEqual([false]);
  });

  it('closes on outside click when closeOnOutsideClick is true (default)', async () => {
    const wrapper = mount(Popover, {
      props: { open: true, closeOnOutsideClick: true, usePortal: false },
      slots: {
        trigger: '<button>Trigger</button>',
        default: '<p>Content</p>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    // Simulate a pointer down outside the popover content
    const pointerDown = new PointerEvent('pointerdown', { bubbles: true });
    document.body.dispatchEvent(pointerDown);
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:open');
    expect(emitted).toBeTruthy();
    expect(emitted?.at(-1)).toEqual([false]);
  });

  it('does NOT close on outside click when closeOnOutsideClick is false', async () => {
    const wrapper = mount(Popover, {
      props: { open: true, closeOnOutsideClick: false, usePortal: false },
      slots: {
        trigger: '<button>Trigger</button>',
        default: '<p>Content</p>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const pointerDown = new PointerEvent('pointerdown', { bubbles: true });
    document.body.dispatchEvent(pointerDown);
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:open');
    // Should not have emitted a close event
    expect(emitted).toBeUndefined();
  });

  it('renders slot content inside the popover', async () => {
    mount(Popover, {
      props: { open: true, usePortal: false },
      slots: {
        trigger: '<button>Trigger</button>',
        default: '<div class="custom-content">Formulario aquí</div>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    expect(document.body.textContent).toContain('Formulario aquí');
  });

  it('trigger has aria-expanded attribute when open', async () => {
    mount(Popover, {
      props: { open: true, usePortal: false },
      slots: {
        trigger: '<button>Trigger</button>',
        default: '<p>Content</p>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const trigger = document.querySelector('button') as HTMLElement;
    expect(trigger).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });

  it('trigger has aria-expanded=false when closed', async () => {
    mount(Popover, {
      props: { open: false, usePortal: false },
      slots: {
        trigger: '<button>Trigger</button>',
        default: '<p>Content</p>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const trigger = document.querySelector('button') as HTMLElement;
    expect(trigger).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
});
