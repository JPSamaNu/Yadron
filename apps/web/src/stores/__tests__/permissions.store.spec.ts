/**
 * Unit tests for `usePermissionsStore` (task 10.3).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

import { useAuthStore } from '../auth.store';
import { usePermissionsStore } from '../permissions.store';

function mockFetch(status: number, body: unknown): ReturnType<typeof vi.fn> {
  const text = body === undefined ? '' : JSON.stringify(body);
  const fn = vi.fn(async () =>
    new Response(text, { status, headers: { 'content-type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('usePermissionsStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('loadPermissions populates the map and hydrates auth', async () => {
    mockFetch(200, {
      userId: 'u1',
      accountId: 'a1',
      permVersion: 7,
      permissions: [
        { code: 'shipment.quote.create', effect: 'ALLOW', reason: 'ROLE', dataScope: 'OWN' },
        { code: 'backoffice.rates.edit', effect: 'DENY', reason: 'NO_GRANT', isDangerous: true },
      ],
    });

    const perms = usePermissionsStore();
    await perms.loadPermissions();

    expect(perms.loaded).toBe(true);
    expect(perms.permVersion).toBe(7);
    expect(perms.can('shipment.quote.create')).toBe(true);
    expect(perms.can('backoffice.rates.edit')).toBe(false);

    const auth = useAuthStore();
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.userId).toBe('u1');
    expect(auth.permVersion).toBe(7);
  });

  it('can returns false for unknown codes', async () => {
    mockFetch(200, {
      userId: 'u1',
      accountId: 'a1',
      permVersion: 1,
      permissions: [],
    });

    const perms = usePermissionsStore();
    await perms.loadPermissions();

    expect(perms.can('nonexistent.code')).toBe(false);
  });

  it('markStale flips loaded back to false', async () => {
    mockFetch(200, {
      userId: 'u1',
      accountId: 'a1',
      permVersion: 1,
      permissions: [],
    });

    const perms = usePermissionsStore();
    await perms.loadPermissions();
    expect(perms.loaded).toBe(true);

    perms.markStale();
    expect(perms.loaded).toBe(false);
  });
});
