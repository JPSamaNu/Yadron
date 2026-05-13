/**
 * Unit tests for `AppLayout` (task 10.7).
 *
 * The shell renders a top nav, a sidebar, and `<router-view />`. Nav
 * entries are gated on the permissions store via `useCan`, so tests
 * drive the store with `$patch` to assert visibility behaviour without
 * touching the network.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h } from 'vue';
import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import AppLayout from '../AppLayout.vue';
import { createAppI18n } from '@/locales';
import { useAuthStore } from '@/stores/auth.store';
import { usePermissionsStore } from '@/stores/permissions.store';

const PageView = defineComponent({
  name: 'PageView',
  render() {
    return h('p', { 'data-testid': 'page' }, 'page');
  },
});

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/app/dashboard', name: 'dashboard', component: PageView, meta: { layout: 'app' } },
      { path: '/app/quotes', name: 'quotes', component: PageView, meta: { layout: 'app' } },
      { path: '/app/shipments', name: 'shipments', component: PageView, meta: { layout: 'app' } },
      { path: '/login', name: 'login', component: PageView, meta: { layout: 'auth' } },
    ],
  });
}

describe('AppLayout', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders the brand and the dashboard link unconditionally', async () => {
    const router = makeRouter();
    const i18n = createAppI18n();
    const auth = useAuthStore();
    auth.hydrate({ userId: 'u1', accountId: 'a1' }, 1);
    await router.push('/app/dashboard');
    await router.isReady();

    const wrapper = mount(AppLayout, {
      global: { plugins: [router, i18n] },
    });

    expect(wrapper.get('[data-testid="app-brand"]').text()).toBe('Yadron');
    expect(wrapper.find('[data-testid="nav-dashboard"]').exists()).toBe(true);
  });

  it('hides the quotes + shipments links when the permission store denies them', async () => {
    const router = makeRouter();
    const i18n = createAppI18n();
    const auth = useAuthStore();
    auth.hydrate({ userId: 'u1', accountId: 'a1' }, 1);
    await router.push('/app/dashboard');
    await router.isReady();

    const wrapper = mount(AppLayout, {
      global: { plugins: [router, i18n] },
    });

    expect(wrapper.find('[data-testid="nav-quotes"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="nav-shipments"]').exists()).toBe(false);
  });

  it('shows the quotes and shipments links when the permissions store allows them', async () => {
    const router = makeRouter();
    const i18n = createAppI18n();
    const auth = useAuthStore();
    auth.hydrate({ userId: 'u1', accountId: 'a1' }, 1);

    const perms = usePermissionsStore();
    perms.$patch({
      permissions: {
        'shipment.quote.create': {
          code: 'shipment.quote.create',
          effect: 'ALLOW',
          reason: 'ROLE',
          dataScope: 'OWN',
        },
        'shipment.label.read': {
          code: 'shipment.label.read',
          effect: 'ALLOW',
          reason: 'ROLE',
          dataScope: 'OWN',
        },
      },
      loaded: true,
      permVersion: 1,
    });

    await router.push('/app/dashboard');
    await router.isReady();

    const wrapper = mount(AppLayout, {
      global: { plugins: [router, i18n] },
    });

    expect(wrapper.find('[data-testid="nav-quotes"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="nav-shipments"]').exists()).toBe(true);
  });

  it('renders the logout button that triggers the auth store logout action', async () => {
    const router = makeRouter();
    const i18n = createAppI18n();
    const auth = useAuthStore();
    auth.hydrate({ userId: 'u1', accountId: 'a1' }, 1);

    // Stub the logout POST so the auth store resolves cleanly.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      ),
    );

    await router.push('/app/dashboard');
    await router.isReady();

    const wrapper = mount(AppLayout, {
      global: { plugins: [router, i18n] },
    });

    expect(auth.isAuthenticated).toBe(true);
    await wrapper.get('[data-testid="logout-button"]').trigger('click');
    await flushPromises();

    expect(auth.isAuthenticated).toBe(false);
    expect(router.currentRoute.value.name).toBe('login');
  });

  it('toggles the mobile drawer via the sidebar toggle button', async () => {
    const router = makeRouter();
    const i18n = createAppI18n();
    const auth = useAuthStore();
    auth.hydrate({ userId: 'u1', accountId: 'a1' }, 1);
    await router.push('/app/dashboard');
    await router.isReady();

    const wrapper = mount(AppLayout, {
      global: { plugins: [router, i18n] },
    });

    const toggle = wrapper.get('[data-testid="sidebar-toggle"]');
    expect(toggle.attributes('aria-expanded')).toBe('false');

    await toggle.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('true');
  });
});
