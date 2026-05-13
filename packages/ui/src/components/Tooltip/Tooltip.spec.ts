/**
 * Tooltip.spec.ts — exercises the public contract of `Tooltip.vue`.
 *
 * Covers task 11.25 + requirements 26.2 (WCAG AA), 26.6 (keyboard nav),
 * and design §6.7 (short hint on hover/focus):
 *   - renders trigger content via default slot
 *   - tooltip content is not visible by default (requires hover/focus)
 *   - tooltip shows role="tooltip" when open
 *   - trigger has aria-describedby linking to the tooltip
 *   - content prop renders text inside the tooltip
 *   - content slot renders custom markup inside the tooltip
 *   - placement prop is forwarded (data-side attribute)
 *   - tooltip hides when open is set to false
 *
 * Note: Reka-UI Tooltip renders the visible content in a positioned div
 * with `data-side` and `class="tooltip-content"`, and places a visually
 * hidden `<span role="tooltip">` for screen readers. Tests use the
 * controlled `open` prop and `usePortal: false` for reliable assertions.
 */

import { mount, flushPromises } from '@vue/test-utils';
import { describe, expect, it, afterEach } from 'vitest';
import { nextTick } from 'vue';

import Tooltip from './Tooltip.vue';

/** Helper to wait for Reka-UI's internal async rendering. */
async function waitForRekaUI() {
  await nextTick();
  await flushPromises();
  await nextTick();
  await flushPromises();
}

describe('Tooltip.vue', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders the trigger element via default slot', async () => {
    const wrapper = mount(Tooltip, {
      props: { content: 'Hint text', usePortal: false },
      slots: { default: '<button>Trigger</button>' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    expect(wrapper.text()).toContain('Trigger');
  });

  it('does not show tooltip content when closed', async () => {
    mount(Tooltip, {
      props: { content: 'Hidden hint', usePortal: false, open: false },
      slots: { default: '<button>Trigger</button>' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tooltipContent = document.querySelector('.tooltip-content');
    expect(tooltipContent).toBeNull();
  });

  it('shows tooltip content when open is true', async () => {
    mount(Tooltip, {
      props: { content: 'Visible hint', usePortal: false, open: true },
      slots: { default: '<button>Trigger</button>' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tooltipContent = document.querySelector('.tooltip-content');
    expect(tooltipContent).not.toBeNull();
    expect(tooltipContent!.textContent).toContain('Visible hint');
  });

  it('renders a visually hidden element with role="tooltip" for screen readers', async () => {
    mount(Tooltip, {
      props: { content: 'A11y hint', usePortal: false, open: true },
      slots: { default: '<button>Trigger</button>' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tooltipRole = document.querySelector('[role="tooltip"]');
    expect(tooltipRole).not.toBeNull();
    expect(tooltipRole!.textContent).toContain('A11y hint');
  });

  it('renders content prop text inside the tooltip', async () => {
    mount(Tooltip, {
      props: { content: 'Información útil', usePortal: false, open: true },
      slots: { default: '<button>Trigger</button>' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tooltipContent = document.querySelector('.tooltip-content');
    expect(tooltipContent).not.toBeNull();
    expect(tooltipContent!.textContent).toContain('Información útil');
  });

  it('renders content slot for custom markup', async () => {
    mount(Tooltip, {
      props: { usePortal: false, open: true },
      slots: {
        default: '<button>Trigger</button>',
        content: '<strong>Bold hint</strong>',
      },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tooltipContent = document.querySelector('.tooltip-content');
    expect(tooltipContent).not.toBeNull();
    expect(tooltipContent!.innerHTML).toContain('<strong>Bold hint</strong>');
  });

  it('applies data-side attribute matching placement prop', async () => {
    mount(Tooltip, {
      props: { content: 'Bottom tip', placement: 'bottom', usePortal: false, open: true },
      slots: { default: '<button>Trigger</button>' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const tooltipContent = document.querySelector('.tooltip-content');
    expect(tooltipContent).not.toBeNull();
    expect(tooltipContent!.getAttribute('data-side')).toBe('bottom');
  });

  it('sets aria-describedby on the trigger linking to the tooltip', async () => {
    mount(Tooltip, {
      props: { content: 'Accessible hint', usePortal: false, open: true },
      slots: { default: '<button>Trigger</button>' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    const trigger = document.querySelector('button') as HTMLElement;
    const tooltipRole = document.querySelector('[role="tooltip"]');
    expect(tooltipRole).not.toBeNull();

    // Reka-UI sets aria-describedby on the trigger referencing the tooltip id
    const describedBy = trigger.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(tooltipRole!.id).toBe(describedBy);
  });

  it('does not render tooltip content when open is not provided (uncontrolled, closed by default)', async () => {
    mount(Tooltip, {
      props: { content: 'Uncontrolled hint', usePortal: false },
      slots: { default: '<button>Trigger</button>' },
      attachTo: document.body,
    });
    await waitForRekaUI();

    // Without open prop, tooltip starts closed (requires hover/focus to open)
    const tooltipContent = document.querySelector('.tooltip-content');
    expect(tooltipContent).toBeNull();
  });
});
