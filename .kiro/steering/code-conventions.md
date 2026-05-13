# Code Conventions

Universal coding rules for the Yadron platform. Every file in the monorepo must comply.

## TypeScript Strict Mode

`tsconfig.base.json` enforces:

```json
{
  "strict": true,
  "noUncheckedIndexedAccess": true,
  "noImplicitOverride": true,
  "noPropertyAccessFromIndexSignature": true,
  "exactOptionalPropertyTypes": true,
  "useUnknownInCatchVariables": true,
  "verbatimModuleSyntax": true,
  "moduleResolution": "bundler"
}
```

Hard rules:
- **No `any`.** Use `unknown` at boundaries, then narrow. ESLint `@typescript-eslint/no-explicit-any` = error.
- **No non-null assertion `!`.** Use narrowing or `assertDefined()`.
- **`const` over `let`**, `let` over `var` (var banned).
- **`readonly` by default** on interface fields unless mutation is explicit intent.

## Dependency Versioning

- **Exact version pins only.** No `^` or `~` in `package.json`.
- Use `corepack` to enforce pnpm version.
- Run `pnpm audit` in CI — fail on high/critical vulnerabilities.
- Prefer well-known, actively maintained packages. Flag unusual names.

## Environment Variables

- **Single entry point**: `apps/api/src/infra/config/env.ts` is the ONLY file that reads `process.env`.
- Validated with `zod` at boot. Missing/malformed vars = loud failure.
- ESLint rule `no-direct-env` fails on `process.env` anywhere else.
- Naming: `SCREAMING_SNAKE_CASE`, prefixed by subsystem (`AUTH_`, `CARRIER_`, `PAC_`, `PAYMENT_`, `STORAGE_`, `DATABASE_`, `REDIS_`).
- `.env.example` tracked in git; `.env` gitignored.

## Module Boundary Rules

- Modules import from other modules ONLY via `index.ts` public exports.
- `import from '@/modules/auth/services/some-service'` → **ESLint error**.
- `import from '@/modules/auth'` → correct.
- Enforced by `eslint-plugin-boundaries`.
- Cross-subgraph imports go through an explicit port (hexagonal style).

## Result<T, E> Pattern

- Domain services return `Result<T, DomainError>` for expected failures.
- `Result` is a discriminated union: `{ ok: true, value: T } | { ok: false, error: E }`.
- Methods: `map`, `mapErr`, `flatMap`, `unwrap`, `unwrapOr`.
- Throw `DomainError` subclasses only for unexpected/unrecoverable failures.

## DomainError Hierarchy

```
DomainError (base)
├── AuthError (AUTH_*)
├── HierarchyError (HIERARCHY_*)
├── BalanceError (BALANCE_*)
├── CarrierError (CARRIER_*)
├── PaymentError (PAYMENT_*)
└── ... (one subclass per module)
```

- Error codes are a shared enum in `packages/contracts/src/types/error-codes.ts`.
- Adding a new code without updating the enum = TypeScript compile error.
- Global `HttpExceptionFilter` maps `DomainError` → HTTP status + envelope.
- Never `catch (e) { /* ignore */ }`. If truly ignoring: `logger.debug({ e }, 'ignored because …')`.
- Never throw strings.

## File & Folder Naming

| Target | Convention | Example |
|--------|-----------|---------|
| Folders | `kebab-case` | `carrier-adapters/`, `rate-overrides/` |
| TypeScript files | `kebab-case.ts` with role dot | `rate-resolver.service.ts`, `login.dto.ts` |
| Vue components | `PascalCase.vue` | `ShipmentCard.vue` |
| Stories/tests | `ComponentName.stories.ts`, `*.spec.ts` | `Button.stories.ts` |
| Constants/enums | `kebab-case.ts` exporting `SCREAMING_SNAKE` | `queue-names.ts` |

## Export Rules

- **Named exports only.** Default exports forbidden.
- Exception: Vue SFCs (`.vue`) where default export is required by the compiler.
- Every module has an `index.ts` that re-exports the public API surface.

## Type vs Interface Policy

- **`interface`** for object shapes: entities, DTOs, domain contracts (extensible).
- **`type`** for unions, tuples, mapped types, function types, utility compositions.

## Generics Policy

- Use generics only when the type variable is consumed by the return type or constrains multiple params.
- Prefer `TEntity`/`TKey` over single-character `T` when >1 generic.
- Do not over-abstract. If constrained to one concrete shape, inline it.

## API Contract Shape

```typescript
// Success
type ApiOk<T> = { data: T; meta?: Record<string, unknown> };

// Paginated list
type ApiList<T> = { data: T[]; meta: { page: number; pageSize: number; total: number; hasMore: boolean } };

// Error
type ApiError = { error: { code: string; message: string; details?: Record<string, unknown>; traceId: string } };
```

- Pagination: `?page=<n>&pageSize=<n>` (1-indexed, max 100, default 25).
- Mutating POST endpoints require `Idempotency-Key` header.

## Comments & Documentation

- Code comments explain **why**, not what. If the name isn't clear, rename.
- **JSDoc required** on: exported service methods, adapter interface methods, permission codes, event topic constants.
- **Not required** on: private helpers with self-evident names, DTO fields mirroring domain docs, standard CRUD controllers.
- Module `README.md` mandatory: responsibility, public API, invariants, open questions.

## Git Commit Convention

```
<type>(<scope>): <subject>
```

- `type`: `feat | fix | refactor | docs | test | chore | perf | build | ci | style`
- `scope`: module or package (`api/carriers`, `web/quoting`, `ui/button`, `deps`)
- `subject`: imperative, ≤72 chars, no period
- Body explains *why*, not *what*
- Footer: `BREAKING CHANGE: …`, `Closes #…`
- Enforced via `commitlint` + Husky pre-commit

## Lint & Format

- ESLint: `@typescript-eslint`, `eslint-plugin-vue`, `eslint-plugin-import`, `eslint-plugin-boundaries`, `eslint-plugin-security`
- Prettier for formatting only
- Husky pre-commit: lint-staged (eslint + prettier on changed files)
- Pre-push: `pnpm typecheck && pnpm test --run`
