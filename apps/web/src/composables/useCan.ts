/**
 * `useCan` — reactive permission check for components (task 10.5).
 *
 * Wraps `usePermissionsStore().can(code)` in a `computed` so template
 * bindings, `v-if` blocks, and element-attribute bindings re-render
 * when the permission map changes (e.g., the `permVersion` stale
 * reload wired in task 23.3).
 *
 * Design refs: §3.4 (the permissions store is the single source of
 * truth for UI gating; every consumer reads through it).
 * Requirement refs: 5.7, 39.1.
 *
 * Usage:
 *   const canEditRates = useCan('backoffice.rates.edit');
 *   // inside template: `v-if="canEditRates"`.
 */

import { computed, type ComputedRef } from 'vue';

import { usePermissionsStore } from '@/stores/permissions.store';
import type { PermissionCode } from '@/types/global';

/**
 * Returns a reactive boolean that is `true` iff the authenticated
 * principal holds an `ALLOW` decision for `code`.
 *
 * The computed is cheap — the store lookup is an object index — so
 * callers can invoke `useCan` per element without worrying about
 * batching. When the permissions map has not been loaded yet the
 * result is `false`, matching the router guard's pessimistic default.
 */
export function useCan(code: PermissionCode): ComputedRef<boolean> {
  const store = usePermissionsStore();
  return computed(() => store.can(code));
}
