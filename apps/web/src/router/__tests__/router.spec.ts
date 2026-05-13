/**
 * Unit tests for the `beforeEach` navigation guard (task 10.2).
 *
 * The guard calls `useAuthStore()` + `usePermissionsStore()` at
 * invocation time, so we install a fresh Pinia per test and drive the
 * stores directly (no HTTP). For the permission-loaded case we
 * pre-populate the map; for the unauthenticated case we leave both
 * stores in their default state.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';

import { authGuard } from '../guards';
import { routes } from '../routes';
import { useAuthStore } from '@/stores/auth.store';
import { usePermissionsStore } from '@/stores/permissions.store';

function makeRouter(): ReturnType<typeof createRouter> {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [...routes],
  });
  router.beforeEach(authGuard);
  return router;
}

describe('authGuard', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('allows anonymous access to public routes', async () => {
    const router = makeRouter();
    await router.push('/login');
    expect(router.currentRoute.value.name).toBe('login');
  });

  it('redirects to /login with a redirect query when hitting a protected route anonymously', async () => {
    const router = makeRouter();
    await router.push('/app/dashboard');
    expect(router.currentRoute.value.name).toBe('login');
    expect(router.currentRoute.value.query['redirect']).toBe('/app/dashboard');
  });

  it('admits an authenticated user to routes that only require auth', async () => {
    const router = makeRouter();
    const auth = useAuthStore();
    auth.hydrate({ userId: 'u1', accountId: 'a1' }, 1);

    await router.push('/app/dashboard');
    expect(router.currentRoute.value.name).toBe('dashboard');
  });

  it('redirects to /403 when the user lacks the required permission', async () => {
    const router = makeRouter();
    const auth = useAuthStore();
    auth.hydrate({ userId: 'u1', accountId: 'a1' }, 1);

    const perms = usePermissionsStore();
    perms.$patch({
      permissions: {
        'shipment.quote.create': {
          code: 'shipment.quote.create',
          effect: 'DENY',
          reason: 'NO_GRANT',
        },
      },
      loaded: true,
      permVersion: 1,
    });

    await router.push('/app/quotes');
    expect(router.currentRoute.value.name).toBe('forbidden');
  });

  it('admits a user with an ALLOW decision on the required permission', async () => {
    const router = makeRouter();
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
      },
      loaded: true,
      permVersion: 1,
    });

    await router.push('/app/quotes');
    expect(router.currentRoute.value.name).toBe('quotes');
  });

  it('lazy-loads the permission map when hitting a gated route for the first time', async () => {
    const router = makeRouter();
    const auth = useAuthStore();
    auth.hydrate({ userId: 'u1', accountId: 'a1' }, 1);

    // Stub `fetch` so the guard's `loadPermissions` call resolves with
    // an ALLOW decision for the target permission.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              userId: 'u1',
              accountId: 'a1',
              permVersion: 2,
              permissions: [
                {
                  code: 'shipment.quote.create',
                  effect: 'ALLOW',
                  reason: 'ROLE',
                  dataScope: 'OWN',
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      ),
    );

    await router.push('/app/quotes');
    expect(router.currentRoute.value.name).toBe('quotes');

    const perms = usePermissionsStore();
    expect(perms.loaded).toBe(true);
    expect(perms.permVersion).toBe(2);
  });

  it('catch-all redirects unknown paths to /404', async () => {
    const router = makeRouter();
    // Vue Router emits a cosmetic warning on the `(.*)*` match with
    // the default push signature; using `replace` with the full path
    // dodges it without changing the assertion.
    await router.replace({ path: '/does-not-exist' });
    expect(router.currentRoute.value.name).toBe('not-found');
  });
});
