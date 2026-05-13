# @yadron/ui

Yadron design system — primitives, tokens, and composite components consumed by `apps/web`.

Scope of this package lands incrementally across phase 11 tasks. Task **11.1** ships
the token foundation; components and Storybook follow in 11.3 / 11.4.

## Three-layer token model (design §6.8)

The token system is intentionally layered so theming stays source-of-truth and
components never touch raw palette values.

1. **Global tokens** — raw palette and scale values.
   _Examples:_ `--color-primary-500`, `--space-4`, `--radius-md`, `--font-size-base`.
   _Authored in:_ `src/tokens/*.ts` and emitted by `src/tokens/index.css` into `:root`.
2. **Alias tokens** — semantic roles layered on top of the global palette.
   _Examples:_ `--color-surface-base`, `--color-text-primary`, `--color-action-primary-bg`, `--color-focus-ring`.
   _Theming:_ light defaults live on `:root`; dark overrides live on `[data-theme="dark"]`.
3. **Component tokens** — per-component overrides that compose from alias tokens.
   _Examples:_ `--button-primary-bg`, `--input-border`, `--card-shadow`.
   Components never reach past this layer; reaching into globals is a lint error (task 11.2).

## Consuming tokens

### From CSS (Vue / plain CSS)

```ts
// one-time side-effect import — usually in the Vue app entry.
import '@yadron/ui/tokens';
```

```css
.my-card {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--card-radius);
  box-shadow: var(--card-shadow);
  color: var(--color-text-primary);
  padding: var(--space-4);
}
```

### From TypeScript (literal types, palette values)

```ts
import { primary, spacing, radius, fontSize } from '@yadron/ui/tokens/values';

primary[500]; // '#F25A1C'
spacing[4]; // '1rem'
radius.md; // '0.25rem'
fontSize.base; // '0.875rem'
```

## Dark mode

Toggle by setting `data-theme="dark"` on `<html>` (or any ancestor). No
component changes are required — alias tokens re-resolve automatically.

```ts
document.documentElement.dataset.theme = 'dark';
```

Dark mode polish is scheduled for **Phase 3** (design §0.1 Q12); tokens are
already structured for it.

## Brand anchor

`--color-primary-500 = #F25A1C` — **Yadron Persimmon**. Hex literals live only
in `src/tokens/color.ts` and `src/tokens/index.css`. Any other occurrence is a
bug and will fail the `lint:tokens` script landing in task 11.2.

## Accessibility

`@media (prefers-reduced-motion: reduce)` zeroes out every motion duration.
Component authors should prefer tokenized durations so this toggle takes effect
without per-component code.
