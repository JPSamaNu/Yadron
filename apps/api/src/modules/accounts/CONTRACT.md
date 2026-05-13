# `src/modules/accounts` — public contract

This is the surface the rest of the API depends on. Anything *not*
listed here is internal and can change without notice. Breaking
changes land as a new entry under [Changelog](#changelog).

## Exports (via `./index.ts`)

```ts
// Module
export { AccountsModule } from './accounts.module';

// Orchestrator service
export {
  AccountService,
  ACCOUNTS_TOPIC,
  type CreateAccountInput,
  type MoveSubtreeInput,
} from './services/account.service';

// Policy
export {
  DepthWarningService,
  DEFAULT_SOFT_DEPTH_LIMIT,
} from './services/depth-warning.service';

// Repository (used by rate resolution / permission materializer)
export {
  AccountRepository,
  HIERARCHY_CYCLE_SENTINEL,
  type InsertAccountInput,
} from './repositories/account.repository';

// Domain value types
export type {
  Account,
  AccountSettings,
  AccountSettingsPatch,
  BillingModality,
  CreateAccountOutput,
  InvoiceFrequency,
  MoveSubtreeOutput,
  SoftDepthWarning,
  TaxDataSharingPolicy,
} from './domain/account-types';

// Typed errors (matched via `instanceof`, mapped by the HTTP filter)
export {
  HierarchyCycleForbiddenError,
  HierarchyCrossTenantMoveForbiddenError,
  HierarchySoftDepthWarningError,
} from './domain/errors';

// DTO schemas + classes
export { CreateAccountDto, CreateAccountSchema } from './dto/create-account.dto';
export { MoveSubtreeDto, MoveSubtreeSchema } from './dto/move-subtree.dto';
export {
  UpdateAccountSettingsDto,
  UpdateAccountSettingsSchema,
} from './dto/update-account-settings.dto';

// HTTP controller (used only for test scaffolding; Nest instantiates it)
export { AccountsController } from './controllers/accounts.controller';
```

## `AccountService`

```ts
class AccountService {
  create(input: CreateAccountInput): Promise<CreateAccountOutput>;
  ancestorsOf(accountId: string): Promise<Account[]>;           // self → root
  subtreeOf(accountId: string): Promise<Account[]>;              // self → leaves
  moveSubtree(input: MoveSubtreeInput): Promise<MoveSubtreeOutput>;
  getSettings(accountId: string): Promise<AccountSettings>;
  updateSettings(
    accountId: string,
    patch: AccountSettingsPatch,
    actorUserId?: string,
  ): Promise<AccountSettings>;
}
```

### Behaviour guarantees

- **Transactional.** Every mutation runs inside a single
  `prisma.$transaction`. The domain write, the `audit_log` row, and
  the `outbox_event` row commit atomically. Downstream failures
  roll all three back.
- **Ordering of `ancestorsOf`.** Self first, root last. Callers that
  need root→self simply `.reverse()`.
- **Ordering of `subtreeOf`.** Shallowest first, deepest last; ties
  broken by `id` ascending for deterministic output.
- **`moveSubtree` reordering.** `affectedAccountIds` lists every
  account whose `path` changed, starting with the moved node and
  descending through its subtree in `nlevel` ascending order.
- **`create` soft-depth warning.** When the new depth exceeds the
  configured soft limit (default 5), the output carries a
  `warning` payload. The account is still created.

### Error contract

| Scenario                                    | Exception                                     | HTTP | Code                                    |
| ------------------------------------------- | --------------------------------------------- | ---- | --------------------------------------- |
| Moving an account under its own descendant  | `HierarchyCycleForbiddenError`                | 409  | `HIERARCHY_CYCLE_FORBIDDEN`             |
| Moving into a different tenant root         | `HierarchyCrossTenantMoveForbiddenError`      | 403  | `HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN` |
| Depth exceeds soft limit (when promoted)    | `HierarchySoftDepthWarningError` (optional)   | 422  | `HIERARCHY_SOFT_DEPTH_WARNING`          |
| Unknown account id in any method            | Generic `Error('Account not found: …')`       | 500  | `INTERNAL_ERROR` (through HTTP filter)  |

## Outbox topics

```ts
ACCOUNTS_TOPIC = {
  CREATED:           'account.created',
  MOVED:             'account.moved',
  SETTINGS_UPDATED:  'account.settings_updated',
};
```

Consumers subscribe to these topics via the outbox drainer's routing
table. The payload shapes live inline in the service and may evolve
additively.

## `DepthWarningService`

```ts
class DepthWarningService {
  readonly limit: number;                                    // soft limit
  check(actualDepth: number): SoftDepthWarning | undefined;  // pure
}
```

Injected through a factory provider so a later task can swap the
default literal for a tenant-scoped value without touching any call
site.

## Permission requirements

Controllers enforce these; any caller bypassing the HTTP layer must
enforce them at the service layer (e.g. the registration service
uses `AccountService.create` directly and is gated separately).

| Method                          | Required permission           |
| ------------------------------- | ----------------------------- |
| `create`                        | `account.hierarchy.manage`    |
| `ancestorsOf` / `subtreeOf`     | `account.hierarchy.manage`    |
| `moveSubtree`                   | `account.hierarchy.manage`    |
| `getSettings` / `updateSettings`| `account.settings.edit`       |

## Stability

Additive changes — new optional input fields on `CreateAccountInput`
/ `AccountSettingsPatch`, new topic constants, new fields on
`SoftDepthWarning` — are backward compatible.

Breaking changes include: renaming / removing any exported symbol,
changing an error's `code`, changing an outbox topic string,
changing the semantics of the transaction boundary.

## Changelog

- **2026-05-13** — Initial public contract.
  - Barrel: `AccountsModule`, `AccountService`, `AccountRepository`,
    `DepthWarningService`, typed errors, outbox topics.
  - HTTP: `POST /accounts`, `GET /accounts/:id/ancestors`,
    `GET /accounts/:id/subtree`, `POST /accounts/:id/move`,
    `GET /accounts/:id/settings`, `PATCH /accounts/:id/settings`.
