# Frontend Conventions

How we write frontend code in `apps/web/` and `packages/ui/`. Vue 3 Composition API only.

## Framework Rules

- **Vue 3 + `<script setup>` + TypeScript** — no Options API, no `defineComponent()`.
- **Vite 5** for dev server and build.
- **No Tailwind.** Semantic CSS with design tokens. Revisit at Phase 3.
- **No React, no Svelte.** Vue is the single frontend framework.

## SFC Internal Order

Every `.vue` file follows this canonical order:

```vue
<script setup lang="ts">
// 1. Imports — external first, then internal, alphabetized within groups.
// 2. Props — defineProps<Props>().
// 3. Emits — defineEmits<Emits>().
// 4. Slots — defineSlots<Slots>() (Vue 3.3+).
// 5. Composables & stores.
// 6. Local reactive state (ref/reactive).
// 7. Computed.
// 8. Watchers.
// 9. Lifecycle hooks.
// 10. Methods.
// 11. Expose (defineExpose({...})) if needed.
</script>

<template>
  <!-- template -->
</template>

<style scoped>
/* scoped styles using tokens; no magic values */
</style>
```

### Hard rules

- Props/emits **always typed** — never `defineProps(['x'])`.
- Computed for derived state; avoid watchers for things computed synchronously.
- No inline event handlers with logic — extract to a method.
- Max file size: **300 lines**. Over → split into subcomponents.

## Pinia Stores

### Global stores (`apps/web/src/stores/`)

Only genuinely-global state lives here:
- `session.ts` — auth state, tokens, user info
- `permissions.ts` — permission map, `permVersion`, `useCan()` source

### Feature-local stores (`features/<x>/stores/`)

Feature-specific state stays inside the feature folder. Never import a feature store from another feature.

### Store conventions

- Use `defineStore` with setup syntax (Composition API style).
- Store IDs: `kebab-case` matching the file name.
- Actions that call the API use the generated OpenAPI client.
- Stores are the single source of truth for their domain — components read from stores, not from local API calls.

## vue-i18n with ICU

- Library: **vue-i18n v9** with ICU MessageFormat.
- Message files: `apps/web/src/locales/<locale>.json`.
- Use `useI18n()` in `<script setup>` — never `$t()` in templates (Composition API only).
- ICU features: plurals, select, number formatting.
- ESLint rule `no-hardcoded-strings` fails on literal user-facing strings in templates.
- Backend error codes are translated on the frontend by mapping `error.code → i18n key`.

```vue
<script setup lang="ts">
import { useI18n } from 'vue-i18n';
const { t } = useI18n();
</script>

<template>
  <p>{{ t('shipments.count', { count: total }) }}</p>
</template>
```

## Design Token Usage

**Rule: No raw hex, no raw px in component CSS.** Every value references a CSS custom property from `tokens.css`.

```css
/* ✅ Correct */
.card {
  padding: var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-neutral-0);
  color: var(--color-neutral-700);
  box-shadow: var(--shadow-sm);
}

/* ❌ Wrong */
.card {
  padding: 16px;
  border-radius: 8px;
  background: #FFFFFF;
  color: #3F3832;
}
```

### Token categories

| Category | Prefix | Example |
|----------|--------|---------|
| Color | `--color-` | `--color-primary-500`, `--color-neutral-100` |
| Spacing | `--space-` | `--space-1` (4px), `--space-4` (16px) |
| Typography | `--font-`, `--text-` | `--font-sans`, `--text-sm` |
| Radius | `--radius-` | `--radius-sm`, `--radius-md` |
| Shadow | `--shadow-` | `--shadow-sm`, `--shadow-md` |
| Motion | `--duration-`, `--ease-` | `--duration-fast`, `--ease-out` |

### Styling rules

- Use `<style scoped>` for component styles (default).
- Global styles only in `styles/base.css`.
- Class naming: BEM-lite within a component (`.card`, `.card__header`, `.card--highlighted`).
- One `variant="primary"` Button per view's main content area (convention, not enforced by code).

## Component Naming

- File name: `PascalCase.vue` (e.g., `ShipmentCard.vue`, `RateOverrideForm.vue`).
- Multi-word names required (Vue style guide rule).
- Prefix with feature context when ambiguous: `QuotingResultCard.vue`, not `Card.vue`.
- Design system components live in `packages/ui/src/components/<Name>/`.

## Feature Folder Structure

```
features/<name>/
├── views/              # Routed page components
├── components/         # Feature-specific components (not shared)
├── composables/        # Feature-specific composables
├── stores/             # Feature-local Pinia stores
└── api.ts              # Wrapper around the generated OpenAPI client for this feature
```

- Each feature mirrors a backend module.
- Cross-feature dependencies go through `core/` or `packages/ui` — never direct imports between features.

## Router Conventions

### Route meta

Every route carries `meta.permission` for the permission guard:

```typescript
{
  path: '/shipments/purchase',
  component: PurchaseView,
  meta: { permission: 'shipment.label.purchase' }
}
```

### Guards

- `beforeEach` guard checks `meta.permission` against the Pinia permissions store.
- If permission is missing → redirect to `/403`.
- Auth guard redirects unauthenticated users to `/login`.

### Naming

- Route names: `kebab-case` matching the path (`shipment-purchase`, `backoffice-rates`).
- Lazy-load all views: `component: () => import('./views/PurchaseView.vue')`.

## OpenAPI Codegen Usage

- Generated client lives in `packages/contracts/src/openapi.ts`.
- Regenerated from `GET /api/v1/openapi.json` after backend API changes.
- Each feature wraps the generated client in a local `api.ts` for ergonomics.
- Never call `fetch` directly — always go through the generated client.
- Types from the generated client are the source of truth for request/response shapes.

## Permission Enforcement (Frontend)

Frontend guards are **UX, never security**. Backend always remains the authority.

### Composable `useCan(code)`

```vue
<script setup lang="ts">
import { useCan } from '@/composables/useCan';
const canPurchase = useCan('shipment.label.purchase');
</script>

<template>
  <Button v-if="canPurchase" @click="onPurchase">Contratar guía</Button>
</template>
```

### Directive `v-can`

```vue
<Button v-can="'backoffice.rates.edit'">Editar tarifa</Button>
```

### Permission map lifecycle

1. Loaded once per session via `GET /api/v1/me/permissions`.
2. Stored in Pinia `permissions` store.
3. Refreshed when `permVersion` in a response differs from the stored version.

## Accessibility (WCAG AA)

- All interactive elements must be keyboard-accessible.
- Use semantic HTML (`<button>`, `<nav>`, `<main>`, `<h1>`–`<h6>`).
- ARIA attributes where semantic HTML is insufficient.
- Color contrast: minimum 4.5:1 for normal text, 3:1 for large text.
- Focus indicators visible on all interactive elements.
