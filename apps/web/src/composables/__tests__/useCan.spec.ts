/**
 * Unit tests for `useCan` (task 10.5).
 *
 * The composable is a thin reactive wrapper over the permissions
 * store, so the spec drives the store directly (no HTTP) and checks
 * that mutating the map flips the computed value on the next tick.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h, nextTick } from 'vue';
import { mount } from '@vue/test-utils';

import { useCan } from '../useCan';
import { usePermissionsStore } from '@/stores/permissions.store';

function makeHost(code: string): ReturnType<typeof defineComponent> {
  return defineComponent({
    name: 'CanHost',
    setup() {
      const allowed = useCan(code);
      return () => h('span', { 'data-testid': 'flag' }, allowed.value ? 'yes' : 'no');
    },
  });
}

describe('useCan', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('returns false when the permissions map is empty', () => {
    const wrapper = mount(makeHost('shipment.quote.create'));
    expect(wrapper.get('[data-testid="flag"]').text()).toBe('no');
  });

  it('returns true when the store reports ALLOW for the code', () => {
    const perms = usePermissionsStore();
    perms.$patch({
      permissions: {
        'shipment.quote.create': {
          code: 'shipment.quote.create',
          effect: 'ALLOW',
          reason: 'ROLE',
          dataScope: 'OWN',
        },
      },
      loaded: true,
      permVersion: 1,
    });

    const wrapper = mount(makeHost('shipment.quote.create'));
    expect(wrapper.get('[data-testid="flag"]').text()).toBe('yes');
  });

  it('flips when the store is patched to DENY', async () => {
    const perms = usePermissionsStore();
    perms.$patch({
      permissions: {
        'shipment.quote.create': {
          code: 'shipment.quote.create',
          effect: 'ALLOW',
          reason: 'ROLE',
          dataScope: 'OWN',
        },
      },
      loaded: true,
      permVersion: 1,
    });

    const wrapper = mount(makeHost('shipment.quote.create'));
    expect(wrapper.get('[data-testid="flag"]').text()).toBe('yes');

    perms.$patch({
      permissions: {
        'shipment.quote.create': {
          code: 'shipment.quote.create',
          effect: 'DENY',
          reason: 'NO_GRANT',
        },
      },
    });
    await nextTick();
    expect(wrapper.get('[data-testid="flag"]').text()).toBe('no');
  });

  it('returns false for codes not present in the map', () => {
    const perms = usePermissionsStore();
    perms.$patch({
      permissions: {
        'shipment.quote.create': {
          code: 'shipment.quote.create',
          effect: 'ALLOW',
          reason: 'ROLE',
        },
      },
      loaded: true,
      permVersion: 1,
    });

    const wrapper = mount(makeHost('backoffice.rates.edit'));
    expect(wrapper.get('[data-testid="flag"]').text()).toBe('no');
  });
});
