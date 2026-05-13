# `src/modules/addresses` — public contract

This is the surface the rest of the API depends on. Anything *not*
listed here is internal and can change without notice. Breaking
changes land as a new entry under [Changelog](#changelog).

## Exports (via `./index.ts`)

```ts
// Module
export { AddressesModule } from './addresses.module';

// Orchestrator services
export { AddressService } from './services/address.service';
export { PostalCodeService } from './services/postal-code.service';

// Repositories (used by future modules that project address data,
// e.g. shipments, quoting — they snapshot `from`/`to` at purchase
// time but read the book through these classes).
export {
  AddressRepository,
  type InsertAddressInput,
  type UpdateAddressRow,
} from './repositories/address.repository';

export {
  PostalCodeRepository,
  type PostalCodeRow,
} from './repositories/postal-code.repository';

// Domain value types
export type {
  Address,
  CreateAddressInput,
  CreateAddressOutput,
  PostalCodeExpansion,
  UpdateAddressInput,
} from './domain/address-types';

// Geocoder port + Phase 1 stub adapter
export {
  GEOCODER,
  type GeocodeInput,
  type GeocodeResult,
  type IGeocoder,
} from './domain/geocoder.port';
export { StubGeocoder } from './adapters/stub-geocoder';

// Typed errors (matched via `instanceof`, mapped by the HTTP filter)
export {
  AddressNameConflictError,
  AddressNotFoundError,
} from './domain/errors';

// DTO schemas + classes
export {
  CreateAddressDto,
  CreateAddressSchema,
  type CreateAddressDtoInput,
} from './dto/create-address.dto';

export {
  UpdateAddressDto,
  UpdateAddressSchema,
  type UpdateAddressDtoInput,
} from './dto/update-address.dto';

// HTTP controllers (Nest instantiates them; exported for test scaffolding)
export { AddressesController } from './controllers/addresses.controller';
export { PostalCodeController } from './controllers/postal-code.controller';
```

## `AddressService`

```ts
class AddressService {
  create(input: CreateAddressInput): Promise<CreateAddressOutput>;

  update(
    id: string,
    patch: UpdateAddressInput,
    principal: DataScopedPrincipal,
  ): Promise<CreateAddressOutput>;

  delete(
    id: string,
    principal: DataScopedPrincipal,
    actorUserId?: string,
  ): Promise<void>;

  setDefault(
    id: string,
    principal: DataScopedPrincipal,
    actorUserId?: string,
  ): Promise<Address>;

  list(principal: DataScopedPrincipal): Promise<readonly Address[]>;

  findById(
    id: string,
    principal: DataScopedPrincipal,
  ): Promise<Address | null>;

  findByIdOrThrow(
    id: string,
    principal: DataScopedPrincipal,
  ): Promise<Address>;

  findByAccount(accountId: string): Promise<readonly Address[]>;
}
```

### Behaviour guarantees

- **Transactional.** `create`, `update`, `delete`, `setDefault`
  run their domain writes and their `audit_log` row inside the
  same `prisma.$transaction`. A rollback leaves no ghost audit
  entry.
- **Postal-code expansion.** `create` and `update` (when the
  postal code changes) call `PostalCodeService.lookup`. When the
  code resolves, missing `municipality` / `state` are filled in
  from the cache. When the code is unknown, `needsManualReview`
  surfaces in the response envelope; caller-supplied values are
  kept as-is.
- **Geocoding.** Calls `IGeocoder.geocode` for every create and
  for every update that touches a location-bearing field. Phase 1
  binds `StubGeocoder` (always returns `null`); Phase 3 swaps in
  a real provider.
- **`(accountId, name)` uniqueness.** Enforced by a DB unique
  index. The service pre-checks before every insert / rename so
  the error envelope carries the meaningful detail instead of a
  raw Prisma `P2002`.
- **Default address invariant.** When `isDefault: true` is set on
  create or update, the service clears every other default on the
  same account in the same transaction. `setDefault` is
  idempotent — calling twice on the same row leaves the DB
  unchanged and writes no audit row.
- **Tenant scoping.** `findById` / `findByIdOrThrow` / `list` /
  `update` / `delete` / `setDefault` respect the caller's
  `DataScope`. Cross-tenant reads return `null` / throw
  `AddressNotFoundError`; the service never leaks existence of
  rows in another tenant.
- **Hard delete.** `delete` removes the row outright; historical
  shipments / quotes snapshot `to`/`from` at purchase time so
  they are unaffected.

### Error contract

| Scenario                                           | Exception                    | HTTP | Code        |
| -------------------------------------------------- | ---------------------------- | ---- | ----------- |
| Id unknown or outside tenant scope                 | `AddressNotFoundError`       | 404  | `NOT_FOUND` |
| Duplicate `(accountId, name)` on create or rename  | `AddressNameConflictError`   | 409  | `CONFLICT`  |
| Audit insert failure                               | `AuditWriteFailedError`      | 500  | `AUDIT_WRITE_FAILED` |

## `PostalCodeService`

```ts
class PostalCodeService {
  lookup(code: string, countryCode: string): Promise<PostalCodeExpansion>;
}
```

### Behaviour guarantees

- **Single entry point** for requirement 6.2 + 6.3. When the code
  resolves, `colonias[]` carries every colonia the code spans in
  the country, and `municipality` + `state` are the shared values
  across rows.
- **`needsManualReview` fallback** for unknown codes OR for
  cache-poisoning cases where rows disagree on municipality /
  state — the service refuses to pick one arbitrarily.
- **Country normalisation.** `countryCode` is trimmed and
  uppercased before the lookup so callers do not have to.

## HTTP surface

| Method + route                                 | Required permission |
| ---------------------------------------------- | ------------------- |
| `GET    /addresses`                            | `address.read`      |
| `GET    /addresses/:id`                        | `address.read`      |
| `POST   /addresses`                            | `address.create`    |
| `PATCH  /addresses/:id`                        | `address.update`    |
| `POST   /addresses/:id/default`                | `address.update`    |
| `DELETE /addresses/:id`                        | `address.delete`    |
| `GET    /postal-codes/:code?country=MX`        | `address.read`      |

## Audit actions

Every mutation writes one `audit_log` row with one of these
actions, inside the same PG transaction as the domain write:

| Action            | Written by                     |
| ----------------- | ------------------------------ |
| `address.create`  | `AddressService.create`        |
| `address.update`  | `AddressService.update`        |
| `address.update`  | `AddressService.setDefault` (when state changes) |
| `address.delete`  | `AddressService.delete`        |

## Stability

Additive changes — new optional input fields on
`CreateAddressInput` / `UpdateAddressInput`, new fields on
`Address`, new optional fields on `GeocodeInput` — are backward
compatible.

Breaking changes include: renaming / removing any exported
symbol, changing an error's `code`, changing a required
permission code, changing the audit action string for an
existing mutation.

## Changelog

- **2026-05-14** — Initial public contract.
  - Barrel: `AddressesModule`, `AddressService`,
    `PostalCodeService`, their repositories, domain types, the
    `IGeocoder` port, `StubGeocoder`, typed errors, DTOs, and
    controllers.
  - HTTP: `GET /addresses`, `GET /addresses/:id`,
    `POST /addresses`, `PATCH /addresses/:id`,
    `POST /addresses/:id/default`, `DELETE /addresses/:id`,
    `GET /postal-codes/:code`.
