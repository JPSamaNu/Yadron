# `src/modules/accounts`

Unbounded account hierarchy — tenants, sub-cuentas, and per-account
settings — for the Yadron API. Tasks 15.1 – 15.7 (`P1.1` in the spec).

## Responsibility

- Create **root accounts** (tenant roots) and **child accounts**
  (sub-cuentas) under an existing parent.
- Walk the tree: `ancestorsOf(id)` (self → root) and `subtreeOf(id)`
  (shallowest → deepest, inclusive of self).
- Reparent a subtree atomically and rewrite every descendant's
  ltree path in the same transaction.
- Read and patch per-account settings (sharing policy, billing
  modality, credit limit, default currency, country, invoice
  frequency).
- Emit `account.created`, `account.moved`, and
  `account.settings_updated` onto the transactional outbox and write
  a matching `audit_log` row on every mutation.

## What lives here

| File                                          | Role                                                                 |
| --------------------------------------------- | -------------------------------------------------------------------- |
| `accounts.module.ts`                          | Nest module wiring. Exports `AccountService`, `AccountRepository`, `DepthWarningService`. |
| `controllers/accounts.controller.ts`          | HTTP surface. Every handler carries `@RequirePermission`.            |
| `services/account.service.ts`                 | Orchestrator. Holds the `$transaction` boundaries.                   |
| `services/depth-warning.service.ts`           | Pure policy that converts a depth into an optional warning payload.  |
| `repositories/account.repository.ts`          | Prisma wrapper, ltree-heavy raw SQL.                                 |
| `domain/account-types.ts`                     | Value types: `Account`, `AccountSettings`, `CreateAccountOutput`, …  |
| `domain/errors.ts`                            | Typed domain errors surfaced on cycles / cross-tenant moves.         |
| `dto/*.dto.ts`                                | Zod-backed request DTOs for the controller.                          |
| `tests/unit/*.spec.ts`                        | Co-located unit tests (vitest).                                      |
| `index.ts`                                    | Public barrel — every consumer imports through this file.            |
| `CONTRACT.md`                                 | Changelog of breaking changes to the barrel.                         |

The persistence model lives in `prisma/schema.prisma::Account` and its
migration `prisma/migrations/20260510222920_account_hierarchy/migration.sql`.
The migration installs:

- a **GiST** index on `path` so `<@` / `@>` walks hit an index,
- a **check** constraint that the first ltree label equals the
  `tenant_root_id` (requirement 2.11),
- a **BEFORE trigger** that keeps `depth = nlevel(path)` on every
  write (requirement 2.2),
- a **cycle-prevention trigger** that raises `P0001` with the
  `HIERARCHY_CYCLE_FORBIDDEN` sentinel when a path update would make
  the new path a descendant of the old.

## ltree conventions

- A UUID is translated into an ltree label by replacing dashes with
  underscores — ltree forbids `-` in labels. The canonical helper
  is `ltreeLabelForAccountId` re-exported from the permissions
  module so every caller uses the same translation.
- A non-root `path` is `parent.path || '.' || child.label`.
- A root `path` is the single ltree label of its own id;
  `tenant_root_id` on a root equals `id`.

## Usage

```ts
import { AccountService } from '@/modules/accounts';

@Injectable()
export class OnboardingService {
  constructor(private readonly accounts: AccountService) {}

  async registerTenant(name: string, userId: string) {
    const { account, warning } = await this.accounts.create({
      parentAccountId: null, // root
      name,
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
      actorUserId: userId,
    });
    // account.tenantRootId === account.id
    // warning is undefined at depth 1
    return account;
  }
}
```

### Move subtree

```ts
const { account, affectedAccountIds } =
  await this.accounts.moveSubtree({
    sourceAccountId,
    newParentAccountId,
    actorUserId,
  });
```

- Rejects with `HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN` (HTTP 403) if
  the new parent lives under a different tenant root.
- Rejects with `HIERARCHY_CYCLE_FORBIDDEN` (HTTP 409) if the new
  parent is the source or any descendant of it.
- Every descendant's `path` is rewritten in the same PG transaction
  as the audit entry and the `account.moved` outbox event.

### Soft depth warning

- Created accounts are non-blocking — the service never rejects by
  depth.
- When the new account's depth exceeds the service's soft limit
  (default 5 — see `DEFAULT_SOFT_DEPTH_LIMIT`), the response body
  carries `meta.warning = { code: 'HIERARCHY_SOFT_DEPTH_WARNING',
  softLimit, actualDepth }`.
- Tenants that want a hard cap wrap the warning into an error at
  the call site (the `HierarchySoftDepthWarningError` export lets
  them `throw` when appropriate).

## Invariants

- Cross-tenant moves are impossible. The tenant root is
  denormalized on every row and the move service rejects a change
  whose target lives under a different root.
- Cycles are impossible. Both the application-side check and the
  DB trigger enforce it.
- `depth === nlevel(path)` always. The BEFORE trigger is the
  enforcement point; the application treats the column as read-only
  and re-fetches after every insert / move.
- Every mutation writes an audit entry in the same transaction. A
  rolled-back move leaves no audit row behind.
- Every mutation writes a matching outbox event in the same
  transaction.

## Permissions

| Endpoint                                 | Permission                    |
| ---------------------------------------- | ----------------------------- |
| `POST /accounts`                         | `account.hierarchy.manage`    |
| `GET /accounts/:id/ancestors`            | `account.hierarchy.manage`    |
| `GET /accounts/:id/subtree`              | `account.hierarchy.manage`    |
| `POST /accounts/:id/move`                | `account.hierarchy.manage`    |
| `GET /accounts/:id/settings`             | `account.settings.edit`       |
| `PATCH /accounts/:id/settings`           | `account.settings.edit`       |

Registration of the very first tenant root bypasses the HTTP layer
and uses `AccountService.create(...)` directly (task 12 /
`RegistrationService`).

## Mexican-Spanish vocabulary

- A **sub-cuenta** is what the product surfaces as a child account.
  Code keeps the English identifier `Account` (design rule §1 of
  `domain-glossary.md`).
- The account hierarchy powers future **tarifa** overrides, CFDI
  `TaxProfile` inheritance, and the permission resolver's
  `SUBTREE` data scope.

## Non-goals

- Deleting an account. The model soft-deletes via `disabledAt`, but
  this phase ships no endpoint. Hard delete requires a coordinated
  FK restraint walk (users, roles, invitations, outbox) and lives
  in a later phase.
- Tenant-scoped tax profile storage. Task 47.x owns
  `tax_profile.edit`.
- Rate overrides at the account level. Task 19.x (Rates module) owns
  `backoffice.rates.override.edit`.
