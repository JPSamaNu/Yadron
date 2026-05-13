/**
 * Unit tests for `AuthLayout` (task 10.7).
 *
 * Focus on the shell's contract — it renders the Yadron brand, exposes
 * a `<router-view />` slot, and pulls every visible label through the
 * shared i18n instance. Brand color / visual polish lands in task 11.x.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h } from 'vue';
import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

import AuthLayout from '../AuthLayout.vue';
import { createAppI18n } from '@/locales';

const HelloView = defineComponent({
  name: 'HelloView',
  render() {
    return h('p', { 'data-testid': 'hello' }, 'hola');
  },
});

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/login',
        name: 'login',
        component: HelloView,
        meta: { layout: 'auth' },
      },
    ],
  });
}

describe('AuthLayout', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('renders the Yadron brand wordmark from i18n', async () => {
    const router = makeRouter();
    const i18n = createAppI18n();
    await router.push('/login');
    await router.isReady();

    const wrapper = mount(AuthLayout, {
      global: { plugins: [router, i18n] },
    });

    const brand = wrapper.get('[data-testid="auth-brand"]');
    expect(brand.text()).toBe('Yadron');
  });

  it('renders the active route through <router-view />', async () => {
    const router = makeRouter();
    const i18n = createAppI18n();
    await router.push('/login');
    await router.isReady();

    const wrapper = mount(AuthLayout, {
      global: { plugins: [router, i18n] },
    });

    expect(wrapper.get('[data-testid="hello"]').text()).toBe('hola');
  });

  it('exposes a single main landmark', async () => {
    const router = makeRouter();
    const i18n = createAppI18n();
    await router.push('/login');
    await router.isReady();

    const wrapper = mount(AuthLayout, {
      global: { plugins: [router, i18n] },
    });

    const mains = wrapper.findAll('main');
    expect(mains.length).toBe(1);
    expect(mains[0]?.classes()).toContain('auth-layout');
  });
});
