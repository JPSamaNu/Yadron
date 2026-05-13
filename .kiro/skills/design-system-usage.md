# Skill: Design System Usage

## When to activate
- Building new Vue components or views
- Using design tokens in styles
- Adding or modifying components in `packages/ui`
- Ensuring accessibility compliance

## Key files
- `packages/ui/src/tokens/` — color, typography, spacing, radius, shadow, motion
- `packages/ui/src/components/` — 30+ MVP components
- `packages/ui/src/index.ts` — public barrel (only import from here)
- `apps/web/src/views/` — feature views consuming the design system

## Import pattern
```typescript
import { Button, Input, Toast, useToast, type ToastVariant } from '@yadron/ui';
```

Never import from internal paths like `@yadron/ui/src/components/Button/Button.vue`.

## Token usage in styles
```css
/* Always use CSS custom properties from tokens */
.card {
  padding: var(--space-4);
  border-radius: var(--radius-md);
  background: var(--color-neutral-0);
  box-shadow: var(--shadow-sm);
}

/* NEVER use raw values */
.card { padding: 16px; } /* ❌ */
```

## Component conventions
- File name: `PascalCase.vue`
- Props: always typed via `defineProps<Props>()`
- Emits: always typed via `defineEmits<Emits>()`
- Max 300 lines per SFC — split into subcomponents if larger
- Use `<style scoped>` with BEM-lite naming

## Accessibility requirements (WCAG AA)
- All interactive elements keyboard-accessible
- Semantic HTML (`<button>`, `<nav>`, `<main>`)
- Color contrast: 4.5:1 normal text, 3:1 large text
- Focus indicators on all interactive elements
- ARIA attributes where semantic HTML is insufficient

## Toast usage
```typescript
import { useToast } from '@yadron/ui';

const toast = useToast();
toast.show({ variant: 'success', title: 'Guía creada' });
toast.show({ variant: 'error', title: 'Error al guardar', duration: 0 }); // persistent
```

## Dark mode
- Tokens emit both `:root` and `[data-theme="dark"]` values
- Components use CSS custom properties — dark mode is automatic
- Test both themes when adding new components
