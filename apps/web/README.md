# apps/web

Vue 3 + Vite SPA for the Yadron end-user app and backoffice (tasks 10.1–10.8).

## Stack

- Vue 3.5 (Composition API, `<script setup lang="ts">`)
- Vite 5 (dev server + build)
- vue-router 4 (history mode, route-level permission meta)
- Pinia 2 (auth + permissions stores)
- Vitest 2 (jsdom environment, colocated `*.spec.ts`)

## Scripts

```sh
corepack pnpm -C apps/web dev        # Vite dev server on :5173 with /api/v1 proxy
corepack pnpm -C apps/web build      # vue-tsc + vite build to dist/
corepack pnpm -C apps/web preview    # serve dist/
corepack pnpm -C apps/web typecheck  # vue-tsc --noEmit
corepack pnpm -C apps/web lint       # eslint src
corepack pnpm -C apps/web test       # vitest run
```

## Layout

- `src/main.ts` — app bootstrap, mounts Pinia + router on `#app`.
- `src/App.vue` — shell with a single `<RouterView />`.
- `src/router/` — route table + permission guard (task 10.2).
- `src/stores/` — `useAuthStore`, `usePermissionsStore` (task 10.3).
- `src/api/client.ts` — fetch wrapper with CSRF echo + envelope parsing.
- `src/views/` — placeholder views. Real UI lands in tasks 10.7 / 10.8
  and per-feature tasks.
- `src/types/global.d.ts` — hand-written mirrors of the API shape;
  regenerated from OpenAPI in task 10.6.

Design refs: §1.1, §1.2, §3.4, §4.3.
