/**
 * Unit tests for `LoginView` (task 10.8).
 *
 * The view wraps the auth store's typed `LoginResult` with a small
 * state machine — happy path, MFA prompt, error display. Tests stub
 * `fetch` so the store exercises the real envelope parsing while the
 * network stays out of the loop.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import LoginView from '../LoginView.vue';
import { createAppI18n } from '@/locales';

const DashboardStub = defineComponent({
  name: 'DashboardStub',
  render() {
    return h('p', { 'data-testid': 'dashboard' }, 'dashboard');
  },
});

const ForgotStub = defineComponent({
  name: 'ForgotStub',
  render() {
    return h('p', 'forgot');
  },
});

const RegisterStub = defineComponent({
  name: 'RegisterStub',
  render() {
    return h('p', 'register');
  },
});

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'login', component: LoginView },
      { path: '/app/dashboard', name: 'dashboard', component: DashboardStub },
      { path: '/forgot-password', name: 'forgot-password', component: ForgotStub },
      { path: '/register', name: 'register', component: RegisterStub },
    ],
  });
}

function mockFetch(status: number, body: unknown): ReturnType<typeof vi.fn> {
  const text = body === undefined ? '' : JSON.stringify(body);
  const fn = vi.fn(async () =>
    new Response(text, { status, headers: { 'content-type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('LoginView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('redirects to /app/dashboard on a successful login', async () => {
    mockFetch(200, { ok: true, user: { userId: 'u1', accountId: 'a1' } });

    const router = makeRouter();
    await router.push('/login');
    await router.isReady();

    const wrapper = mount(LoginView, {
      global: { plugins: [router, createAppI18n()] },
    });

    await wrapper.get('[data-testid="login-email"]').setValue('owner@example.mx');
    await wrapper.get('[data-testid="login-password"]').setValue('password123');
    await wrapper.get('[data-testid="login-submit"]').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.name).toBe('dashboard');
  });

  it('surfaces the TOTP field when the server requires MFA', async () => {
    mockFetch(401, {
      ok: false,
      error: { code: 'AUTH_MFA_REQUIRED', message: 'MFA required' },
    });

    const router = makeRouter();
    await router.push('/login');
    await router.isReady();

    const wrapper = mount(LoginView, {
      global: { plugins: [router, createAppI18n()] },
    });

    expect(wrapper.find('[data-testid="login-totp"]').exists()).toBe(false);

    await wrapper.get('[data-testid="login-email"]').setValue('owner@example.mx');
    await wrapper.get('[data-testid="login-password"]').setValue('password123');
    await wrapper.get('[data-testid="login-submit"]').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[data-testid="login-totp"]').exists()).toBe(true);
    expect(wrapper.get('.login-view__title').text()).toBe('Verificación en dos pasos');
    expect(router.currentRoute.value.name).toBe('login');
  });

  it('shows a localized error on invalid credentials', async () => {
    mockFetch(401, {
      ok: false,
      error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'nope' },
    });

    const router = makeRouter();
    await router.push('/login');
    await router.isReady();

    const wrapper = mount(LoginView, {
      global: { plugins: [router, createAppI18n()] },
    });

    await wrapper.get('[data-testid="login-email"]').setValue('owner@example.mx');
    await wrapper.get('[data-testid="login-password"]').setValue('wrong');
    await wrapper.get('[data-testid="login-submit"]').trigger('submit');
    await flushPromises();

    const err = wrapper.get('[data-testid="login-error"]');
    expect(err.text()).toBe('Correo o contraseña incorrectos');
    expect(router.currentRoute.value.name).toBe('login');
  });

  it('honors the ?redirect query on success', async () => {
    mockFetch(200, { ok: true, user: { userId: 'u1', accountId: 'a1' } });

    const router = makeRouter();
    // Extra route so the redirect has somewhere to go.
    router.addRoute({
      path: '/app/quotes',
      name: 'quotes',
      component: defineComponent({ render: () => h('p', 'q') }),
    });
    await router.push('/login?redirect=/app/quotes');
    await router.isReady();

    const wrapper = mount(LoginView, {
      global: { plugins: [router, createAppI18n()] },
    });

    await wrapper.get('[data-testid="login-email"]').setValue('owner@example.mx');
    await wrapper.get('[data-testid="login-password"]').setValue('password123');
    await wrapper.get('[data-testid="login-submit"]').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe('/app/quotes');
  });
});
