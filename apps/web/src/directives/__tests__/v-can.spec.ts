/**
 * Unit tests for the `v-can` directive (task 10.5).
 *
 * We mount a minimal host component with a single `<button>` carrying
 * the directive and drive the permissions store through `$patch` to
 * exercise the ALLOW / DENY / missing-code branches. Render functions
 * (not SFC templates) are used so the test runs against the runtime
 * Vue build without needing a template compiler.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h, nextTick, ref, withDirectives } from 'vue';
import { mount } from '@vue/test-utils';

import { canDirective } from '../v-can';
import { usePermissionsStore } from '@/stores/permissions.store';

function makeHost(
  initialCode: string,
  initialStyle?: string,
): ReturnType<typeof defineComponent> {
  return defineComponent({
    name: 'CanButtonHost',
    setup() {
      const code = ref(initialCode);
      return { code };
    },
    render() {
      return withDirectives(
        h(
          'button',
          {
            'data-testid': 'action',
            ...(initialStyle !== undefined ? { style: initialStyle } : {}),
          },
          'Cancelar guía',
        ),
        [[canDirective, this.code]],
      );
    },
  });
}

describe('v-can directive', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('hides the element when the permission is not granted', () => {
    const wrapper = mount(makeHost('shipment.label.cancel'));
    const btn = wrapper.get('[data-testid="action"]').element as HTMLElement;
    expect(btn.style.display).toBe('none');
    expect(btn.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows the element when the store reports ALLOW for the code', () => {
    const perms = usePermissionsStore();
    perms.$patch({
      permissions: {
        'shipment.label.cancel': {
          code: 'shipment.label.cancel',
          effect: 'ALLOW',
          reason: 'ROLE',
          dataScope: 'OWN',
        },
      },
      loaded: true,
      permVersion: 1,
    });

    const wrapper = mount(makeHost('shipment.label.cancel'));
    const btn = wrapper.get('[data-testid="action"]').element as HTMLElement;
    expect(btn.style.display).toBe('');
    expect(btn.getAttribute('aria-hidden')).toBeNull();
  });

  it('re-evaluates when the store changes from ALLOW to DENY', async () => {
    const perms = usePermissionsStore();
    perms.$patch({
      permissions: {
        'shipment.label.cancel': {
          code: 'shipment.label.cancel',
          effect: 'ALLOW',
          reason: 'ROLE',
          dataScope: 'OWN',
        },
      },
      loaded: true,
      permVersion: 1,
    });

    const wrapper = mount(makeHost('shipment.label.cancel'));
    const btn = wrapper.get('[data-testid="action"]').element as HTMLElement;
    expect(btn.style.display).toBe('');

    perms.$patch({
      permissions: {
        'shipment.label.cancel': {
          code: 'shipment.label.cancel',
          effect: 'DENY',
          reason: 'NO_GRANT',
        },
      },
    });
    await nextTick();
    expect(btn.style.display).toBe('none');
  });

  it('hides elements with an empty permission code', () => {
    const wrapper = mount(makeHost(''));
    const btn = wrapper.get('[data-testid="action"]').element as HTMLElement;
    expect(btn.style.display).toBe('none');
  });

  it('preserves the original inline display value when restored', async () => {
    const perms = usePermissionsStore();
    // Start in DENY so the directive captures and overwrites display.
    perms.$patch({
      permissions: {
        'shipment.label.read': {
          code: 'shipment.label.read',
          effect: 'DENY',
          reason: 'NO_GRANT',
        },
      },
      loaded: true,
      permVersion: 1,
    });

    const wrapper = mount(makeHost('shipment.label.read', 'display: inline-block'));
    const el = wrapper.get('[data-testid="action"]').element as HTMLElement;
    expect(el.style.display).toBe('none');

    perms.$patch({
      permissions: {
        'shipment.label.read': {
          code: 'shipment.label.read',
          effect: 'ALLOW',
          reason: 'ROLE',
          dataScope: 'OWN',
        },
      },
    });
    await nextTick();
    // Directive remembered the pre-hide value (`inline-block`) and
    // restored it on re-evaluation.
    expect(el.style.display).toBe('inline-block');
  });
});
