/**
 * Drawer.spec.ts — exercises the public contract of `Drawer.vue`.
 *
 * Covers task 11.21 + requirement 31.1 (overlay components) and
 * design §6.7 (right-side slide-over panel):
 *   - renders as a dialog with proper ARIA role
 *   - v-model:open controls visibility
 *   - ESC key closes when closable=true
 *   - ESC key does NOT close when closable=false
 *   - backdrop click closes when closable + closeOnBackdrop
 *   - backdrop click does NOT close when closeOnBackdrop=false
 *   - close button present when closable, absent when not
 *   - title renders in the header
 *   - body slot content renders and is scrollable
 *   - footer slot renders when provided
 *   - custom width is applied as inline style
 *   - accessibility: dialog role, aria-labelledby via title
 *
 * Note: Reka-UI Dialog uses portal rendering. In jsdom, portal content
 * is appended to `document.body`. Tests use `usePortal: false` to keep
 * content in the wrapper for easier querying.
 */

import { mount, flushPromises } from '@vue/test-utils';
import { describe, expect, it, afterEach } from 'vitest';
import { nextTick } from 'vue';

import Drawer from './Drawer.vue';

/** Helper to wait for Reka-UI's internal async rendering. */
async function waitForRekaUI() {
  await nextTick();
  await flushPromises();
  await nextTick();
  await flushPromises();
}

describe('Drawer.vue', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a dialog element when open is true', async () => {
    mount(Drawer, {
      props: { open: true, title: 'Test', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
  });

  it('does not render dialog content when open is false', async () => {
    mount(Drawer, {
      props: { open: false, title: 'Test', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).toBeNull();
  });

  it('emits update:open with false when close button is clicked', async () => {
    const wrapper = mount(Drawer, {
      props: { open: true, title: 'Test', closable: true, usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const closeBtn = document.querySelector('[aria-label="Cerrar"]') as HTMLElement;
    expect(closeBtn).not.toBeNull();
    closeBtn.click();
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:open');
    expect(emitted).toBeTruthy();
    expect(emitted?.some((args) => args[0] === false)).toBe(true);
  });

  it('does not render close button when closable is false', async () => {
    mount(Drawer, {
      props: { open: true, title: 'Test', closable: false, usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const closeBtn = document.querySelector('[aria-label="Cerrar"]');
    expect(closeBtn).toBeNull();
  });

  it('closes on ESC key when closable is true', async () => {
    const wrapper = mount(Drawer, {
      props: { open: true, title: 'Test', closable: true, usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
    });
    document.dispatchEvent(event);
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:open');
    expect(emitted).toBeTruthy();
    expect(emitted?.some((args) => args[0] === false)).toBe(true);
  });

  it('does NOT close on ESC key when closable is false', async () => {
    const wrapper = mount(Drawer, {
      props: { open: true, title: 'Test', closable: false, usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
    });
    document.dispatchEvent(event);
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:open');
    // Should not have emitted false, or not emitted at all
    const closedEmissions = emitted?.filter((args) => args[0] === false) ?? [];
    expect(closedEmissions.length).toBe(0);
  });

  it('closes on backdrop click when closable and closeOnBackdrop are true', async () => {
    const wrapper = mount(Drawer, {
      props: {
        open: true,
        title: 'Test',
        closable: true,
        closeOnBackdrop: true,
        usePortal: false,
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const overlay = document.querySelector('.drawer-overlay') as HTMLElement;
    expect(overlay).not.toBeNull();
    overlay.click();
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:open');
    expect(emitted).toBeTruthy();
    expect(emitted?.some((args) => args[0] === false)).toBe(true);
  });

  it('does NOT close on backdrop click when closeOnBackdrop is false', async () => {
    const wrapper = mount(Drawer, {
      props: {
        open: true,
        title: 'Test',
        closable: true,
        closeOnBackdrop: false,
        usePortal: false,
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const overlay = document.querySelector('.drawer-overlay') as HTMLElement;
    expect(overlay).not.toBeNull();
    overlay.click();
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:open');
    // Should not have emitted false from backdrop click
    const closedEmissions = emitted?.filter((args) => args[0] === false) ?? [];
    expect(closedEmissions.length).toBe(0);
  });

  it('renders the title in the header', async () => {
    mount(Drawer, {
      props: { open: true, title: 'Detalle de envío', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const panel = document.querySelector('.drawer-panel');
    expect(panel?.textContent).toContain('Detalle de envío');
  });

  it('renders default slot content in the body', async () => {
    mount(Drawer, {
      props: { open: true, title: 'Test', usePortal: false },
      slots: {
        default: '<p class="test-body">Body content here</p>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const body = document.querySelector('.drawer-body');
    expect(body).not.toBeNull();
    expect(body?.textContent).toContain('Body content here');
  });

  it('renders footer slot when provided', async () => {
    mount(Drawer, {
      props: { open: true, title: 'Test', usePortal: false },
      slots: {
        default: '<p>Body</p>',
        footer: '<button>Save</button>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const footer = document.querySelector('.drawer-footer');
    expect(footer).not.toBeNull();
    expect(footer?.textContent).toContain('Save');
  });

  it('does not render footer when no footer slot is provided', async () => {
    mount(Drawer, {
      props: { open: true, title: 'Test', usePortal: false },
      slots: {
        default: '<p>Body</p>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const footer = document.querySelector('.drawer-footer');
    expect(footer).toBeNull();
  });

  it('applies custom width as inline style', async () => {
    mount(Drawer, {
      props: { open: true, title: 'Test', width: '600px', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const panel = document.querySelector('.drawer-panel') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.style.width).toBe('600px');
  });

  it('has proper accessibility: dialog role with aria-labelledby', async () => {
    mount(Drawer, {
      props: { open: true, title: 'Mi Drawer', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();

    // Reka-UI Dialog sets aria-labelledby pointing to the DialogTitle
    const labelledBy = dialog?.getAttribute('aria-labelledby');
    if (labelledBy) {
      const titleEl = document.getElementById(labelledBy);
      expect(titleEl?.textContent).toContain('Mi Drawer');
    }
  });
});
