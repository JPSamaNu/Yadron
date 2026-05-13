/**
 * Global `beforeEach` navigation guard (tasks 10.2 + 23.3).
 *
 * Responsibilities:
 *   - Redirect anonymous users hitting `requiresAuth` routes to
 *     `/login`, carrying the original target in a `redirect` query
 *     parameter so the login flow can bounce back on success.
 *   - Redirect authenticated users without the `requiredPermission`
 *     grant to `/403`. The store's `can` getter is the single source
 *     of truth — design §3.4 / requirement 5.7.
 *   - Lazy-load the permission map on the first permission-gated
 *     navigation so the SPA avoids a blocking round-trip on routes
 *     that only need an authenticated principal.
 *   - Re-load the permission map when `markStale()` has been called
 *     (task 23.2 / 23.3 — permVersion drift detection).
 */

import type { NavigationGuardWithThis, RouteLocationNormalized } from 'vue-router';

import { useAuthStore } from '@/stores/auth.store';
import { usePermissionsStore } from '@/stores/permissions.store';

export const authGuard: NavigationGuardWithThis<undefined> = async (to) => {
  const auth = useAuthStore();

  const requiresAuth = to.meta.requiresAuth === true;
  const requiredPermission = to.meta.requiredPermission;

  if (!requiresAuth && requiredPermission === undefined) {
    return true;
  }

  if (!auth.isAuthenticated) {
    return loginRedirect(to);
  }

  if (requiredPermission !== undefined) {
    const perms = usePermissionsStore();
    if (!perms.loaded) {
      try {
        await perms.loadPermissions();
      } catch {
        // Loading failed — treat as anonymous to avoid granting
        // access on a stale/empty map.
        return loginRedirect(to);
      }
    }
    if (!perms.can(requiredPermission)) {
      return { name: 'forbidden' };
    }
  }

  return true;
};

function loginRedirect(to: RouteLocationNormalized): { name: string; query: Record<string, string> } {
  return {
    name: 'login',
    query: { redirect: to.fullPath },
  };
}
