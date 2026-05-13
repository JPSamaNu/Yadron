/**
 * `v-can` directive — declarative permission gate for elements
 * (task 10.5).
 *
 * ```html
 * <button v-can="'shipment.label.cancel'">Cancelar guía</button>
 * ```
 *
 * When the authenticated principal does not hold an `ALLOW` decision
 * for the bound permission code, the element is hidden by setting
 * `display: none` inline. We keep the node in the DOM (vs. removing
 * it) so the directive stays symmetric across `mounted` /
 * `updated` hooks and does not fight Vue's lifecycle — callers that
 * want the element dropped entirely should reach for `v-if` backed by
 * `useCan(...)`.
 *
 * Reactivity: the directive owns a private `effectScope` so any change
 * to the permissions store (e.g., `loadPermissions` resolving, or the
 * `permVersion` stale refresh wired in task 23.3) flips the element's
 * visibility even when the host component itself has not re-rendered.
 * The scope is torn down in `unmounted` to avoid dangling watchers
 * after the element leaves the tree.
 *
 * Design refs: §3.4 (permissions store = single source of truth).
 * Requirement refs: 5.7, 39.1.
 */

import { effectScope, watchEffect, type Directive, type DirectiveBinding, type EffectScope } from 'vue';

import { usePermissionsStore } from '@/stores/permissions.store';
import type { PermissionCode } from '@/types/global';

/**
 * Sentinel state stashed on the element so we can restore the original
 * `display` value when a DENY flips back to ALLOW. A small per-node
 * object is cheaper than a `WeakMap` lookup and keeps the directive
 * self-contained.
 */
interface CanState {
  originalDisplay: string;
  scope: EffectScope;
}

type CanElement = HTMLElement & { __vCan?: CanState | undefined };

function hide(el: CanElement): void {
  if (el.__vCan !== undefined && el.style.display !== 'none') {
    el.__vCan.originalDisplay = el.style.display;
  }
  el.style.display = 'none';
  el.setAttribute('aria-hidden', 'true');
}

function show(el: CanElement, original: string): void {
  el.style.display = original;
  el.removeAttribute('aria-hidden');
}

function install(el: CanElement, binding: DirectiveBinding<PermissionCode>): void {
  // Capture the original display value before we potentially overwrite
  // it — tests and real usage sometimes apply a non-default display
  // via inline styles (e.g., `inline-block` on a flex ancestor).
  const scope = effectScope();
  el.__vCan = { originalDisplay: el.style.display, scope };

  scope.run(() => {
    const store = usePermissionsStore();
    watchEffect(() => {
      const code = binding.value;
      if (typeof code !== 'string' || code.length === 0) {
        hide(el);
        return;
      }
      if (store.can(code)) {
        const state = el.__vCan;
        show(el, state !== undefined ? state.originalDisplay : '');
      } else {
        hide(el);
      }
    });
  });
}

function teardown(el: CanElement): void {
  if (el.__vCan !== undefined) {
    el.__vCan.scope.stop();
    el.__vCan = undefined;
  }
}

/**
 * Directive definition. Exported so `main.ts` can register it under
 * the `can` name and tests can mount components with it in isolation.
 */
export const canDirective: Directive<CanElement, PermissionCode> = {
  mounted(el, binding) {
    install(el, binding);
  },
  updated(el, binding) {
    // Re-install if the bound code changed so the new value feeds the
    // reactive effect. Idempotent otherwise (teardown + install).
    if (binding.value !== binding.oldValue) {
      teardown(el);
      install(el, binding);
    }
  },
  unmounted(el) {
    teardown(el);
  },
};
