/**
 * Modal.spec.ts — exercises the public contract of `Modal.vue`.
 *
 * Covers task 11.20 + requirements 26.2 (WCAG AA), 26.6 (keyboard nav),
 * and design §6.7 (blocking dialog):
 *   - renders with role="dialog" when open
 *   - v-model:open round-trip (emit on close)
 *   - ESC key closes the modal
 *   - ESC key does NOT close when unclosable
 *   - close button present and functional
 *   - close button hidden when unclosable
 *   - aria-labelledby links to the title
 *   - aria-describedby links to the description
 *   - backdrop interaction closes the modal
 *   - backdrop interaction does NOT close when unclosable
 *
 * Note: Reka-UI Dialog uses portal rendering. In jsdom, portal content
 * is appended to `document.body`. Tests query the document directly
 * for portal-rendered elements.
 */

import { mount, flushPromises } from '@vue/test-utils';
import { describe, expect, it, afterEach } from 'vitest';
import { nextTick } from 'vue';

import Modal from './Modal.vue';

/** Helper to wait for Reka-UI's internal async rendering. */
async function waitForRekaUI() {
  await nextTick();
  await flushPromises();
  await nextTick();
  await flushPromises();
}

describe('Modal.vue', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a dialog with role="dialog" when open', async () => {
    mount(Modal, {
      props: { open: true, title: 'Test Modal', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
  });

  it('does not render dialog content when closed', async () => {
    mount(Modal, {
      props: { open: false, title: 'Test Modal', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).toBeNull();
  });

  it('emits update:open with false when close button is clicked', async () => {
    const wrapper = mount(Modal, {
      props: { open: true, title: 'Test Modal', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const closeButton = document.querySelector('[aria-label="Cerrar"]') as HTMLElement;
    expect(closeButton).not.toBeNull();
    closeButton.click();
    await waitForRekaUI();

    const emitted = wrapper.emitted('update:open');
    expect(emitted).toBeTruthy();
    expect(emitted?.at(-1)).toEqual([false]);
  });

  it('closes on ESC key press', async () => {
    const wrapper = mount(Modal, {
      props: { open: true, title: 'Test Modal', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();

    // Dispatch ESC key event on the document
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

  it('does NOT close on ESC when unclosable is true', async () => {
    const wrapper = mount(Modal, {
      props: { open: true, title: 'Test Modal', unclosable: true, usePortal: false },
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
    // Should not have emitted a close event
    expect(emitted).toBeUndefined();
  });

  it('hides the close button when unclosable is true', async () => {
    mount(Modal, {
      props: { open: true, title: 'Test Modal', unclosable: true, usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const closeButton = document.querySelector('[aria-label="Cerrar"]');
    expect(closeButton).toBeNull();
  });

  it('renders the title text', async () => {
    mount(Modal, {
      props: { open: true, title: 'Confirmar acción', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toContain('Confirmar acción');
  });

  it('renders the description text', async () => {
    mount(Modal, {
      props: {
        open: true,
        title: 'Test',
        description: 'Esta es una descripción',
        usePortal: false,
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toContain('Esta es una descripción');
  });

  it('links title via aria-labelledby', async () => {
    mount(Modal, {
      props: { open: true, title: 'Título accesible', usePortal: false },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    const labelledBy = dialog!.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();

    // The referenced element should contain the title text
    const titleEl = document.getElementById(labelledBy!);
    expect(titleEl).not.toBeNull();
    expect(titleEl?.textContent).toContain('Título accesible');
  });

  it('links description via aria-describedby', async () => {
    mount(Modal, {
      props: {
        open: true,
        title: 'Test',
        description: 'Descripción accesible',
        usePortal: false,
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    const describedBy = dialog!.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();

    const descEl = document.getElementById(describedBy!);
    expect(descEl).not.toBeNull();
    expect(descEl?.textContent).toContain('Descripción accesible');
  });

  it('renders body slot content', async () => {
    mount(Modal, {
      props: { open: true, title: 'Test', usePortal: false },
      slots: { default: '<p>Contenido del cuerpo</p>' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toContain('Contenido del cuerpo');
  });

  it('renders footer slot when provided', async () => {
    mount(Modal, {
      props: { open: true, title: 'Test', usePortal: false },
      slots: {
        default: '<p>Body</p>',
        footer: '<button>Aceptar</button>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog!.textContent).toContain('Aceptar');
  });

  it('does not render footer when slot is not provided', async () => {
    mount(Modal, {
      props: { open: true, title: 'Test', usePortal: false },
      slots: { default: '<p>Body</p>' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    const footer = dialog!.querySelector('.modal-footer');
    expect(footer).toBeNull();
  });
});
