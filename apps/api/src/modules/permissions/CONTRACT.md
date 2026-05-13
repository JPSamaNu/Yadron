# `src/modules/permissions` — public contract

Canonical authorization contract for the Yadron API. Every feature
module codes against this document; anything not listed here is
internal and may change without notice.

Tasks 9.1, 9.2, 9.5, 9.6, 9.7, 9.9, and 9.10 are complete. Property
tests (task 9.3, 9.4, 9.8) and the boot-time completeness check
(task 9.6 follow-up) ship as follow-ups and do not alter the public
surface.

## Module purpose

Authorization stack for the Yadron backend: the canonical
permission catalog, a pure resolver, the materialiser + Redis
cache that feeds it, the global `PermissionGuard`, the
`@RequirePermission` / `@RequireAuth` / `@CurrentUser` decorators,
the `TenantScope` helper repositories spread into every query, and
the `/me/permissions` endpoint the Vue 3 SPA consumes on session
boot.

Design refs: §1.8 (multi-tenancy), §1.9 (permission model), §2.4
(permission data model), §3.4 (three-layer enforcement), §4.2
(module layout).

Requirements: 5.1–5.11, 23.10.

## Exports

Imported through the module's public barrel
(`import { ... } from '@/modules/permissions'` — never from
nested `domain/` / `services/` / `guards/` / `repositories/` /
`controllers/` paths; the `boundaries/no-private` ESLint rule
enforces this).

| Export | Kind | Stability |
| --- | --- | --- |
| `PermissionsModule` | NestJS module | stable |
| `PERMISSION_CATALOG` | `readonly` array | stable |
| `SYSTEM_ROLES` | `readonly` array | stable |
| `MX_COUNTRY`, `MXN_CURRENCY`, `ES_MX_LOCALE` | seed data | stable |
| `resolvePermission` | pure function | stable |
| `PermissionResolverService` | service | stable |
| `PermissionMaterializerService` | service | stable |
| `PermissionCacheService` | service | stable |
| `PermissionGuard` | NestJS guard | stable |
| `RequirePermission`, `PERMISSION_METADATA_KEY` | decorator + key | stable |
| `RequireAuth`, `REQUIRE_AUTH_METADATA_KEY` | decorator + key | stable |
| `CurrentUser`, `UserContext` | decorator + type | stable |
| `TenantScope`, `DataScopedPrincipal`, `TenantScopeWhereFragment`, `ltreeLabelForAccountId` | repository helper | stable |
| `MeController`, `MePermissionEntry`, `MePermissionsResponse` | controller + response types | stable |
| `PermissionDeniedError`, `PermissionUserNotFoundError`, `TenantScopeViolationError` | `DomainError` subclasses | stable |
| `DEFAULT_CACHE_TTL_SECONDS`, `MAX_CACHE_TTL_SECONDS`, `PERMISSION_CACHE_KEY_PREFIX` | constants | stable |
| `DataScope`, `PermissionCode`, `PermissionEffect`, `PermissionReason`, `PermissionDecision`, `PermissionCatalogEntry`, `SystemRoleSeed`, `CountrySeed`, `CurrencySeed`, `LocaleSeed` | types | stable |
| `PermissionResolverInput`, `ResolverUser`, `ResolverRoleGrant`, `ResolverUserOverride`, `CachedPermissionState`, `MaterializedPermissionState` | types | stable |

## Services

### `PermissionResolverService`

```ts
resolve(
  userId: string,
  code: PermissionCode,
  ttlSeconds?: number,
): Promise<PermissionDecision | null>
```

* Returns `null` when the user no longer exists — the guard uses
  that to clear cookies + respond 401, not a bare 403.
* Composes the Redis cache (`PermissionCacheService`) + Prisma
  materialiser (`PermissionMaterializerService`) + pure resolver
  (`resolvePermission`). A cache hit with a matching `permVersion`
  skips the full materialisation.
* `ttlSeconds` is clamped to `[1, MAX_CACHE_TTL_SECONDS]`
  (requirement 5.11 — at most one hour). Default
  `DEFAULT_CACHE_TTL_SECONDS = 300`.

### `PermissionMaterializerService`

```ts
loadForUser(userId: string, now: Date): Promise<MaterializedPermissionState>
```

* Read-only load of role grants + user overrides + `permVersion`
  + `disabledAt` in a single Prisma round trip.
* Filters expired `UserPermission` rows against `now` so the cache
  payload stays small.
* Throws `PermissionUserNotFoundError` when the target user is
  missing.

### `PermissionCacheService`

```ts
read(userId: string): Promise<CachedPermissionState | null>
write(userId: string, state: CachedPermissionState, ttlSeconds: number): Promise<void>
invalidate(userId: string): Promise<void>
```

* Cache key format: `yadron:perm:user:<userId>`.
* Wire format is an ISO-string envelope; the service revives
  dates before returning.
* Silent no-op when Redis is unavailable (degraded Upstash, no
  `REDIS_URL` in dev) — the resolver falls through to Prisma.

### Pure resolver

```ts
resolvePermission(input: PermissionResolverInput): PermissionDecision
```

* No I/O, no Nest decorators, no Prisma — feeds directly from
  materialised state + a caller-supplied `now`.
* Decision order (requirement 5.3):
  1. `user.disabledAt !== null` → `DENY / USER_DISABLED`.
  2. Active `UserPermission` with DENY → `DENY / USER_OVERRIDE`.
  3. Active `UserPermission` with ALLOW → `ALLOW / USER_OVERRIDE`.
  4. Union of `RolePermission` grants → `ALLOW / ROLE` at the
     widest granted scope.
  5. Otherwise → `DENY / NO_GRANT`.

## Guard semantics

`PermissionGuard` is registered as an `APP_GUARD` in
`PermissionsModule` so every HTTP handler is covered by default.
Non-HTTP transports (BullMQ workers, WS gateway) bypass the guard
— they run their own auth layer.

For each request the guard reads two metadata keys through
Nest's `Reflector`:

| `@RequirePermission(code)` | `@RequireAuth()` | Behaviour |
| --- | --- | --- |
| set | (any) | Token + `permVersion` + resolver decision. |
| unset | set | Token + `permVersion`, no resolver call. |
| unset | unset | Bypass (public route: `/healthz`, `/auth/*`, OpenAPI). |

On ALLOW the guard attaches a `UserContext`:

```ts
{
  userId: string;
  accountId: string;
  permVersion: number;
  scope?: readonly string[];   // from JWT claim
  dataScope?: DataScope;       // only when permission authorised
}
```

`@RequireAuth()` routes never populate `dataScope` (the resolver
is not consulted). Repositories on those routes that need a
narrowing must call `PermissionResolverService.resolve(...)`
themselves.

### Failure modes

| Condition | Error class | HTTP status | `code` |
| --- | --- | --- | --- |
| Missing / empty access cookie | `AuthTokenInvalidError` | 401 | `AUTH_TOKEN_INVALID` |
| Malformed / tampered / expired / wrong-alg JWT | `AuthTokenInvalidError` | 401 | `AUTH_TOKEN_INVALID` |
| `User` row missing (deleted between issue + request) | `AuthTokenInvalidError` | 401 | `AUTH_TOKEN_INVALID` |
| JWT `permVersion` stale vs DB | `AuthTokenInvalidError` | 401 | `AUTH_TOKEN_INVALID` |
| Resolver returns `null` (user vanished) | `AuthTokenInvalidError` | 401 | `AUTH_TOKEN_INVALID` |
| Resolver returns DENY | `PermissionDeniedError` | 403 | `FORBIDDEN` |
| Unknown `DataScope` value (repo helper) | `TenantScopeViolationError` | 403 | `FORBIDDEN` |

`PermissionDeniedError.details` carries `{ reason, permissionCode }`
so the FE can render an accurate hint — `USER_DISABLED`,
`NO_GRANT`, and `USER_OVERRIDE` map to distinct admin messages
without a second lookup.

## Cache behaviour

* Keys: `yadron:perm:user:<userId>`, one entry per user.
* TTL: caller-controlled per call, clamped to `[1, 3600]` seconds.
* Invalidation: bump `User.permVersion` in the same transaction
  that edits a role / override. The resolver's `permVersion`
  probe detects the bump on the next read and re-materialises.
* Degraded mode: Redis unreachable → `read()` returns `null`,
  `write()` / `invalidate()` no-op, every resolve goes straight
  to Prisma.

## `DataScope` and `TenantScope`

`DataScope` union: `'OWN' | 'ACCOUNT' | 'SUBTREE' | 'GLOBAL'`,
ranked narrow to wide in that order. Role grants pick the widest
matching scope; per-user overrides use their own scope verbatim.

`TenantScope` is the repository-layer helper every tenant-scoped
query routes through (design §1.8, requirement 23.10). Usage:

```ts
import { TenantScope, ltreeLabelForAccountId } from '@/modules/permissions';

const scope = new TenantScope();
const frag = scope.buildWhereFragment(principal);

// Prisma typed path (OWN / ACCOUNT / GLOBAL):
await prisma.shipment.findMany({
  where: {
    ...(frag.accountFilter !== undefined
      ? { accountId: frag.accountFilter }
      : {}),
    ...(frag.ownerUserId !== undefined
      ? { createdByUserId: frag.ownerUserId }
      : {}),
    // ...extra filters
  },
});

// Raw-SQL path (SUBTREE — ltree is Unsupported in Prisma):
const anchor = ltreeLabelForAccountId(principal.accountId);
const clause = scope.ltreeSubtreeClause(anchor);
const rows = await prisma.$queryRaw<Row[]>`
  SELECT s.*
  FROM "shipment" s
  JOIN "account" a ON a.id = s."account_id"
  WHERE ${clause}
`;
```

`TenantScopeWhereFragment.requiresSubtreeClause` flags the
SUBTREE case so callers route through `$queryRaw` rather than
the typed `where`.

## Endpoints (under `/api/v1`)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/me/permissions` | `@RequireAuth()` | Resolves every `PERMISSION_CATALOG` code for the authenticated user. Consumed by the Pinia permissions store. |

### `GET /me/permissions` response

```json
{
  "userId": "...",
  "accountId": "...",
  "permVersion": 7,
  "permissions": [
    {
      "code": "shipment.quote.create",
      "effect": "ALLOW",
      "reason": "ROLE",
      "dataScope": "OWN",
      "isDangerous": false
    },
    {
      "code": "backoffice.rates.edit",
      "effect": "DENY",
      "reason": "NO_GRANT",
      "isDangerous": true
    }
  ]
}
```

Every catalog code appears in `permissions` — the FE never has to
branch on "undefined means deny". `dataScope` is present only on
ALLOW; `isDangerous` echoes the catalog flag so the UI can gate
destructive actions (requirement 20.4) without a second lookup.

## Error codes

| Code | HTTP status | Origin |
| --- | --- | --- |
| `AUTH_TOKEN_INVALID` | 401 | Missing / malformed / stale JWT; shared with the auth module. |
| `FORBIDDEN` | 403 | `PermissionDeniedError` (resolver DENY) and `TenantScopeViolationError` (unknown scope). |
| `USER_DISABLED`, `NO_GRANT`, `USER_OVERRIDE`, `ROLE` | — | Resolver decision reasons, surfaced in `PermissionDecision.reason` and `PermissionDeniedError.details.reason`. |

## Non-goals

* **Bulk resolve** — Phase 2 adds a `resolveMany(userId, codes[])`
  method that materialises once and evaluates every code in
  memory. `GET /me/permissions` today calls `resolve` per code;
  per-call caching makes it cheap but a single bulk path will
  amortise the catalog iteration further.
* **In-process L1 cache** — Phase 2 adds a per-pod memoisation
  layer in front of Redis for hot permissions
  (`shipment.quote.create`, `shipment.label.read`). Invalidation
  still rides on `permVersion`; the L1 map is discarded on a
  miss.
* **PostgreSQL RLS defence-in-depth** — Phase 2 enables row-level
  security using `current_setting('app.account_scope')` as a
  per-request GUC; `TenantScope` becomes the belt-and-suspenders
  layer instead of the single gate.
* **Boot-time `@RequirePermission` completeness check** — a
  follow-up task walks every controller handler and fails
  `pnpm start:dev` when a handler lacks the decorator (per task
  9.6 "Done when"). Until that ships, the ESLint rule
  `prefer-tenant-scoped-repository` and the `AuthTokenInvalidError`
  envelope keep accidental bypasses loud.
* **Boundary-aware admin UI** — the permission admin UI (task
  22.x) reads from this module but introduces its own write
  paths and audit events. The current surface is read-only.

## Stability guarantee

Additive changes (new permission codes, new decorators, new
optional response fields, new `DomainError` subclasses) are
backward compatible. Changes to error codes, decision order,
cache key format, or existing method signatures require a
coordinated rollout across the API, the SPA, and any downstream
integrations.
