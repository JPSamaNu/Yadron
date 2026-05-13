/**
 * Unit tests for `RegisterView` (task 10.8).
 *
 * The view owns a small state machine:
 *   form → check-email    (on 2xx)
 *   form → already-registered (on 409 AUTH_EMAIL_ALREADY_REGISTERED)
 *
 * Client-side validation mirrors the server zod schema; tests assert
 * that local rules fire before a request goes out, and that the
 * successful POST flips the view into the "check your email" state.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import RegisterView from '../RegisterView.vue';
import { createAppI18n } from '@/locales';

const LoginStub = defineComponent({
  name: 'LoginStub',
  render() {
    return h('p', 'login');
  },
});

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/register', name: 'register', component: RegisterView },
      { path: '/login', name: 'login', component: LoginStub },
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

async function fillValidForm(wrapper: ReturnType<typeof mount>): Promise<void> {
  await wrapper.get('[data-testid="register-display-name"]').setValue('Logística Norte');
  await wrapper.get('[data-testid="register-email"]').setValue('owner@example.mx');
  await wrapper.get('[data-testid="register-password"]').setValue('password123');
  await wrapper.get('[data-testid="register-password-confirm"]').setValue('password123');
}

describe('RegisterView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows a validation error when passwords do not match — and does not hit the network', async () => {
    const fetchMock = mockFetch(200, { ok: true, userId: 'u1' });

    const router = makeRouter();
    await router.push('/register');
    await router.isReady();

    const wrapper = mount(RegisterView, {
      global: { plugins: [router, createAppI18n()] },
    });

    await wrapper.get('[data-testid="register-display-name"]').setValue('Logística Norte');
    await wrapper.get('[data-testid="register-email"]').setValue('owner@example.mx');
    await wrapper.get('[data-testid="register-password"]').setValue('password123');
    await wrapper.get('[data-testid="register-password-confirm"]').setValue('different');

    await wrapper.get('[data-testid="register-submit"]').trigger('submit');
    await flushPromises();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(wrapper.get('[data-testid="register-error"]').text()).toBe(
      'Las contraseñas no coinciden',
    );
    expect(wrapper.find('[data-testid="register-check-email"]').exists()).toBe(false);
  });

  it('validates password minimum length client-side', async () => {
    const fetchMock = mockFetch(200, { ok: true, userId: 'u1' });

    const router = makeRouter();
    await router.push('/register');
    await router.isReady();

    const wrapper = mount(RegisterView, {
      global: { plugins: [router, createAppI18n()] },
    });

    await wrapper.get('[data-testid="register-display-name"]').setValue('Logística Norte');
    await wrapper.get('[data-testid="register-email"]').setValue('owner@example.mx');
    await wrapper.get('[data-testid="register-password"]').setValue('short');
    await wrapper.get('[data-testid="register-password-confirm"]').setValue('short');

    await wrapper.get('[data-testid="register-submit"]').trigger('submit');
    await flushPromises();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(wrapper.get('[data-testid="register-error"]').text()).toBe(
      'La contraseña debe tener al menos 8 caracteres',
    );
  });

  it('flips into the check-email state on a successful register', async () => {
    mockFetch(200, { ok: true, userId: 'u1' });

    const router = makeRouter();
    await router.push('/register');
    await router.isReady();

    const wrapper = mount(RegisterView, {
      global: { plugins: [router, createAppI18n()] },
    });

    await fillValidForm(wrapper);
    await wrapper.get('[data-testid="register-submit"]').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[data-testid="register-check-email"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="register-form"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('owner@example.mx');
  });

  it('flips into the already-registered state on 409 AUTH_EMAIL_ALREADY_REGISTERED', async () => {
    mockFetch(409, {
      ok: false,
      error: {
        code: 'AUTH_EMAIL_ALREADY_REGISTERED',
        message: 'already registered',
      },
    });

    const router = makeRouter();
    await router.push('/register');
    await router.isReady();

    const wrapper = mount(RegisterView, {
      global: { plugins: [router, createAppI18n()] },
    });

    await fillValidForm(wrapper);
    await wrapper.get('[data-testid="register-submit"]').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[data-testid="register-already-registered"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="register-form"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('owner@example.mx');
  });
});
