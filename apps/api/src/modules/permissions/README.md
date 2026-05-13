# `src/modules/permissions`

Authorization module for the Yadron backend. Tasks 9.1, 9.2, 9.5,
9.6, 9.7, 9.9, and 9.10 implement the authority every feature
module defers to: the canonical permission catalog, a pure
resolver (decision order locked to requirement 5.3), the Prisma
materialiser + Redis cache that feeds it, the global
`PermissionGuard`, the `@RequirePermission` / `@RequireAuth` /
`@CurrentUser` decorators, the `TenantScope` repository helper,
and the `GET /me/permissions` endpoint the Vue 3 SPA consumes.

Mexican-Spanish is the product language; authorization codes are
English dotted strings (`shipment.label.purchase`,
`backoffice.rates.edit`) because codes are stable API identifiers
— UI copy is resolved from the FE locale pack.

See [`CONTRACT.md`](./CONTRACT.md) for the frozen public surface;
this document focuses on layout, wiring, and developer workflow.

## File layout

| Path | Role |
| --- | --- |
| `permissions.module.ts` | NestJS module wiring; registers `PermissionGuard` as `APP_GUARD`. |
| `index.ts` | Public barrel — every external import routes here. |
| `CONTRACT.md` | Public contract (exports, guard, cache, scope, errors). |
| `README.md` | This file. |
| `domain/permission-catalog.ts` | Canonical catalog + system roles + MX / MXN / es-MX seed data. |
| `domain/permission-resolver.ts` | Pure `resolvePermission` function and resolver types. |
| `services/permission-cache.service.ts` | Redis cache for materialised state. |
| `services/permission-materializer.service.ts` | Prisma load of role grants + overrides. |
| `services/permission-resolver.service.ts` | Orchestrator composing cache + materialiser + resolver. |
| `guards/permission.guard.ts` | Global guard reading `@RequirePermission` / `@RequireAuth`. |
| `decorators/require-permission.decorator.ts` | `@RequirePermission(code)` + metadata key. |
| `decorators/require-auth.decorator.ts` | `@RequireAuth()` + metadata key. |
| `decorators/current-user.decorator.ts` | `@CurrentUser()` + `UserContext`. |
| `repositories/tenant-scoped.repository.ts` | `TenantScope` helper + `ltreeLabelForAccountId`. |
| `controllers/me.controller.ts` | `GET /me/permissions` for the Pinia store. |
| `tests/*.spec.ts` | Vitest unit coverage (~90 tests across the module). |

## Environment

The module itself reads no `process.env`; it depends on the
`RedisService` (for the cache) and the `AuthModule` (for
`TokenSignerService`). The relevant variables live in those
modules:

* `REDIS_URL` — cache backend. When unset the cache no-ops and
  every resolve goes through Prisma.
* `AUTH_JWT_*` — JWT signing + verification. See
  `src/modules/auth/README.md`.
* `DATABASE_URL` — Prisma target. See
  `src/infra/prisma/prisma.service.ts`.

## Usage

### Authorize an HTTP handler

```ts
import {
  CurrentUser,
  RequirePermission,
  type UserContext,
} from '@/modules/permissions';

@Controller('shipments')
export class ShipmentsController {
  @Post('purchase')
  @RequirePermission('shipment.label.purchase')
  async purchase(
    @Body() dto: PurchaseLabelDto,
    @CurrentUser() user: UserContext,
  ) {
    // Guard has already verified the JWT, checked permVersion,
    // resolved the permission, and attached `dataScope` to
    // `user`. The handler picks up from here.
  }
}
```

### Authentication-only endpoints

Routes that need a valid session but no specific permission use
`@RequireAuth()`:

```ts
import { CurrentUser, RequireAuth } from '@/modules/permissions';

@Controller('me')
@RequireAuth()
export class MeController {
  @Get('profile')
  getProfile(@CurrentUser() user: UserContext) {
    // Guard verified the JWT + permVersion; no resolver call.
    // `user.dataScope` is absent on @RequireAuth routes.
  }
}
```

### Narrow queries with `TenantScope`

```ts
import {
  TenantScope,
  ltreeLabelForAccountId,
  type DataScopedPrincipal,
} from '@/modules/permissions';

@Injectable()
export class ShipmentRepository {
  private readonly scope = new TenantScope();

  constructor(private readonly prisma: PrismaService) {}

  async listForPrincipal(principal: DataScopedPrincipal) {
    const frag = this.scope.buildWhereFragment(principal);

    // OWN / ACCOUNT / GLOBAL — route through Prisma's typed API.
    if (!frag.requiresSubtreeClause) {
      return this.prisma.shipment.findMany({
        where: {
          ...(frag.accountFilter !== undefined
            ? { accountId: frag.accountFilter }
            : {}),
          ...(frag.ownerUserId !== undefined
            ? { createdByUserId: frag.ownerUserId }
            : {}),
        },
      });
    }

    // SUBTREE — ltree is Unsupported in the schema, so the
    // filter ships as a raw SQL fragment bound to the caller's
    // subtree anchor.
    const anchor = ltreeLabelForAccountId(principal.accountId);
    const clause = this.scope.ltreeSubtreeClause(anchor);
    return this.prisma.$queryRaw<Shipment[]>`
      SELECT s.*
      FROM "shipment" s
      JOIN "account" a ON a.id = s."account_id"
      WHERE ${clause}
    `;
  }
}
```

### Consume `GET /me/permissions` from the SPA

```ts
// apps/web/src/stores/permissions.ts
const res = await fetch('/api/v1/me/permissions', {
  credentials: 'include',
});
const map = await res.json();
// map = { userId, accountId, permVersion, permissions: [...] }
```

The FE stores `permVersion`; every subsequent 401 with
`AUTH_TOKEN_INVALID` triggers a re-auth followed by a fresh
`GET /me/permissions`. `useCan(code)` and `v-can` compose against
the stored entries.

## ltree notes

`account.path` is declared as `Unsupported("ltree")` in
`prisma/schema.prisma`. Labels are UUIDs with every `-` replaced
by `_` (PostgreSQL forbids `-` inside ltree labels).

* `ltreeLabelForAccountId(accountId)` is the canonical
  translation. Use it wherever a label is emitted — registration,
  subtree filters, admin tooling.
* `TenantScope.ltreeSubtreeClause(label)` returns a
  `Prisma.Sql` fragment (`"account"."path" <@ text2ltree(${label})`)
  safe to spread into any `$queryRaw` template — the label is
  parameterised, and `text2ltree(...)` casts it into the ltree
  column's native form.
* Subtree writes (create child account, move subtree) are
  transactional raw-SQL statements emitted from the accounts
  module (task 15.x); the permissions module only reads the
  path.

## Mexican-Spanish vocabulary

Product copy (UI strings) uses Mexican Spanish. The catalog
entries in `permission-catalog.ts` carry the canonical es-MX
label for every permission:

* **Cotizar envíos** — shipment quoting.
* **Contratar guías** — purchase a shipping label. "Guía" is the
  Mexican term for the shipping label (the same document US
  shippers call a "label").
* **Cancelar guías** — cancel a label.
* **Paquetería** — carrier / shipping provider.
* **Sub-cuenta** — child account under a tenant root.
* **Sub-usuario** — user belonging to a sub-account.
* **CFDI** — Comprobante Fiscal Digital por Internet; the
  Mexican electronic invoice. Referenced by the `cfdi.*`
  permission family.
* **RFC**, **razón social**, **régimen fiscal** — SAT (Mexican
  tax authority) fiscal profile fields, required for CFDI
  issuance.
* **Saldo** — account balance. `balance.*` permissions gate
  reads, top-ups, and manual adjustments.

English remains the language of audit codes
(`auth.email.verified`, `permission.override.edit`), permission
codes, and API identifiers because those are stable machine
contracts. User-facing copy is the FE's locale pack's
responsibility.

## Testing notes

* All unit tests are collocated under `tests/` and follow the
  pattern `*.spec.ts`.
* Tenant-scope tests do not need a live Prisma connection —
  `Prisma.sql\`...\`` returns a structural value with
  `.strings` / `.values` / `.sql` getters the tests introspect
  directly.
* Guard tests build synthetic `ExecutionContext` stubs; the four
  collaborators (Reflector, TokenSigner, Prisma, Resolver) are
  mocked individually so each failure mode is isolated.
* `me.controller.spec.ts` drives the controller against a fake
  resolver; the guard is covered by its own suite.
* Property-based tests for the pure resolver (task 9.3 / 9.4)
  live under `tests/property/` and share the generators with
  the cross-tenant property test (task 9.8).

## Related modules

* `src/modules/auth` — issues the access JWT the guard verifies
  and owns the cookie attributes (`ACCESS_COOKIE_NAME`).
* `src/audit` — every role / override edit and every dangerous
  action writes an audit row. The `reason` field on a
  `PermissionDecision` matches the audit `action` suffix where
  applicable.
* `src/modules/accounts` — owns the `account.path` ltree column.
  The permissions module only reads it through `TenantScope`.
