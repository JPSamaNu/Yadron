/**
 * `usePermissionsStore` — cached permission map (task 10.3 + 23.2).
 *
 * Loads the authenticated user's resolved permission decisions from
 * `GET /api/v1/me/permissions` and exposes a `can(code)` getter that
 * returns `true` only when the decision is `ALLOW`.
 *
 * Design refs: §3.4 ("Permission map is loaded once per session,
 * refreshed when `permVersion` in a subsequent response changes"),
 * §1.9 (permission resolution is the source of truth for UI gating).
 * Requirement refs: 5.6, 5.7.
 *
 * Task 23.2: `refreshPermissions()` transparently reloads the map
 * when the HTTP interceptor detects a `permVersion` drift. The
 * `markStale()` action flips the flag; the router guard then awaits
 * `loadPermissions` before granting access to permission-gated routes.
 */

import { defineStore } from 'pinia';

import { api } from '@/api/client';
import type {
  MePermissionsResponse,
  PermissionCode,
  PermissionDecision,
} from '@/types/global';

import { useAuthStore } from './auth.store';

export interface PermissionsState {
  permissions: Record<PermissionCode, PermissionDecision>;
  loaded: boolean;
  permVersion: number | null;
}

export const usePermissionsStore = defineStore('permissions', {
  state: (): PermissionsState => ({
    permissions: {},
    loaded: false,
    permVersion: null,
  }),
  getters: {
    /**
     * True when the catalog entry for `code` resolves to ALLOW.
     * Returns false for missing codes so callers can treat the store
     * as a total function over `PermissionCode`.
     */
    can(state) {
      return (code: PermissionCode): boolean => {
        const decision = state.permissions[code];
        return decision !== undefined && decision.effect === 'ALLOW';
      };
    },
  },
  actions: {
    /**
     * Fetch the resolved permission map for the authenticated user.
     * Populates the store in-place; hydrates the auth store with the
     * fresh `permVersion` so both stores stay in lockstep.
     */
    async loadPermissions(): Promise<void> {
      const res = await api.get<MePermissionsResponse>('/me/permissions');
      const next: Record<PermissionCode, PermissionDecision> = {};
      for (const entry of res.permissions) {
        next[entry.code] = entry;
      }
      this.permissions = next;
      this.permVersion = res.permVersion;
      this.loaded = true;

      // Keep auth anchored to the server's live permVersion so guards
      // and components reading from either store see the same value.
      const auth = useAuthStore();
      auth.hydrate({ userId: res.userId, accountId: res.accountId }, res.permVersion);
    },

    /**
     * Mark the cached map as stale. The HTTP interceptor (task 23.2)
     * flips this flag when it observes a `permVersion` mismatch;
     * the router guard then awaits `loadPermissions` before granting
     * access to permission-gated routes.
     */
    markStale(): void {
      this.loaded = false;
    },

    /**
     * Refresh the permission map if stale or forced. Called by the
     * HTTP error interceptor on `AUTH_PERM_VERSION_STALE` (401) after
     * a successful token refresh. Returns `true` when the map was
     * successfully reloaded.
     */
    async refreshPermissions(force = false): Promise<boolean> {
      if (!force && this.loaded) return true;
      try {
        await this.loadPermissions();
        return true;
      } catch {
        return false;
      }
    },

    reset(): void {
      this.permissions = {};
      this.loaded = false;
      this.permVersion = null;
    },
  },
});
