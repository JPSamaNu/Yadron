/// <reference types="vite/client" />

/**
 * Vue SFC shim for `@yadron/ui`.
 *
 * Without this, TypeScript refuses to follow `import Foo from './Foo.vue'`
 * since `.vue` files are not resolved by `tsc` directly. The real types
 * come from Volar/vue-tsc during `pnpm -F @yadron/web typecheck`; this
 * shim is only what our standalone `tsc --noEmit` inside `@yadron/ui`
 * needs to accept the import.
 *
 * The inline eslint disables below are intentional and narrowly scoped:
 *   - `no-restricted-syntax` — SFCs must use `export default`.
 *   - `@typescript-eslint/no-explicit-any` — the canonical Vue shim
 *     shape uses `any` for the component's loose generics, matching
 *     the snippet `@vitejs/plugin-vue` documents.
 */

/* eslint-disable no-restricted-syntax, @typescript-eslint/no-explicit-any */
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, any>;
  export default component;
}
/* eslint-enable no-restricted-syntax, @typescript-eslint/no-explicit-any */
