# `src/modules/addresses`

Per-account **address book** plus the MX **postal-code expansion**
path for the Yadron API. Tasks 17.1 – 17.3 (`P1.3` in the spec).

## Responsibility

- Manage the account-scoped address book: CRUD + default-address
  flag + tenant-aware reads.
- Auto-populate `municipality` / `state` (and a colonia pick-list)
  from a seeded MX postal-code cache — requirement 6.2.
- Surface `needsManualReview: true` when the code is unknown so
  the UI can warn without blocking the create — requirement 6.3.
- Expose an `IGeocoder` port so Phase 1 ships a no-op stub and
  Phase 3 swaps in a real provider (Google / Mapbox) without
  touching any call site — requirement 6.5.
- Emit `address.create` / `address.update` / `address.delete`
  audit rows on every mutation, inside the same PG transaction as
  the domain write.

## What lives here

| File                                                  | Role                                                                 |
| ----------------------------------------------------- | -------------------------------------------------------------------- |
| `addresses.module.ts`                                 | Nest module wiring. Exports services, repositories, controllers.     |
| `controllers/addresses.controller.ts`                 | HTTP surface for `/addresses` CRUD + `POST /addresses/:id/default`.  |
| `controllers/postal-code.controller.ts`               | HTTP surface for `GET /postal-codes/:code`.                          |
| `services/address.service.ts`                         | Orchestrator: CRUD + postal-code expansion + geocoding + audit.      |
| `services/postal-code.service.ts`                     | Collapses the multi-row cache query into a single `PostalCodeExpansion`. |
| `repositories/address.repository.ts`                  | Tenant-scoped Prisma wrapper over the `address` table.               |
| `repositories/postal-code.repository.ts`              | Prisma wrapper over the seeded `postal_code` cache.                  |
| `adapters/stub-geocoder.ts`                           | Phase 1 no-op `IGeocoder` adapter — always returns `null`.           |
| `domain/address-types.ts`                             | Value types: `Address`, `CreateAddressInput`, `PostalCodeExpansion`. |
| `domain/errors.ts`                                    | Typed domain errors surfaced on negative paths.                      |
| `domain/geocoder.port.ts`                             | The `IGeocoder` port + `GEOCODER` DI token.                          |
| `dto/create-address.dto.ts`                           | Zod-backed `POST /addresses` payload.                                |
| `dto/update-address.dto.ts`                           | Zod-backed `PATCH /addresses/:id` payload (PATCH semantics).         |
| `tests/unit/*.spec.ts`                                | Co-located unit tests (Vitest).                                      |
| `index.ts`                                            | Public barrel — every consumer imports through this file.            |
| `CONTRACT.md`                                         | Changelog of breaking changes to the barrel.                         |

The persistence model lives in `prisma/schema.prisma::Address`
and `prisma/schema.prisma::PostalCode`; the migration
`prisma/migrations/20260514090000_addresses/migration.sql`
installs:

- the `address` table with a `(account_id, name)` unique index
  and supporting indexes for default-lookup + postal-code search,
- the `postal_code` cache keyed on `(code, colonia, country_code)`
  so one code can map to several colonias,
- an FK `address.account_id → account.id`.

Ten representative MX postal codes (CDMX, GDL, MTY, SPGG, SMA,
Cancún) ship in `prisma/seed.ts` — enough to exercise the
auto-population path end-to-end in Phase 1.

## Usage

### Create an address

```ts
import { AddressService } from '@/modules/addresses';

const { address, postalCodeExpansion } = await addresses.create({
  accountId: actor.accountId,
  name: 'Oficina Polanco',
  recipientName: 'Juan Pérez',
  phone: '+525512345678',
  street: 'Av. Presidente Masaryk',
  numExt: '111',
  postalCode: '11550',
  countryCode: 'MX',
  actorUserId: actor.userId,
});

if (postalCodeExpansion.needsManualReview) {
  // UI prompts the user to confirm municipality + state.
}
```

The service fills missing `municipality` / `state` from the
cache when the code resolves; caller-supplied values are never
overwritten.

### Look up a postal code

```ts
import { PostalCodeService } from '@/modules/addresses';

const expansion = await postalCodes.lookup('11550', 'MX');
// → { colonias: [...], municipality: 'Miguel Hidalgo', state: 'CDMX', needsManualReview: false }
```

### Swap the geocoder in Phase 3

Rebind the `GEOCODER` token in the module's `providers`:

```ts
{ provide: GEOCODER, useClass: GoogleGeocoder }
```

Every call site picks the new adapter up automatically.

## Invariants

- **Per-account uniqueness.** `(account_id, name)` is the DB
  uniqueness point. The service pre-checks before every insert /
  rename so the error envelope carries `AddressNameConflictError`
  (HTTP 409) instead of a raw Prisma `P2002`.
- **Single default per account.** When a new row is saved with
  `isDefault: true`, the service clears every previous default on
  the same account inside the same transaction. `setDefault` is
  idempotent and writes no audit row when the state is unchanged.
- **Tenant scoping.** All reads / writes route through the
  repository's scope filter. Cross-tenant reads surface as `null`
  or `AddressNotFoundError` (HTTP 404); the service never leaks
  existence of rows in another tenant.
- **Transactional audit.** Every mutation writes its audit row
  in the same `prisma.$transaction` as the domain write. A
  rollback leaves no ghost audit entry.
- **Postal-code cache consistency.** When `postal_code` rows
  disagree on municipality / state for the same `(code, country)`
  pair, `PostalCodeService.lookup` surfaces
  `needsManualReview: true` rather than picking arbitrarily.
- **Geocoder null-safety.** A `null` result from the Phase 1 stub
  is passed through unchanged; downstream carriers treat NULL
  lat/lng as "no geocoding available" and fall back to
  postal-code-only routing.

## Permissions

| Endpoint                                       | Permission        |
| ---------------------------------------------- | ----------------- |
| `GET /addresses`, `GET /addresses/:id`         | `address.read`    |
| `POST /addresses`                              | `address.create`  |
| `PATCH /addresses/:id`                         | `address.update`  |
| `POST /addresses/:id/default`                  | `address.update`  |
| `DELETE /addresses/:id`                        | `address.delete`  |
| `GET /postal-codes/:code`                      | `address.read`    |

All four codes live in `PERMISSION_CATALOG` and are granted to
`operator` + `owner` + `admin` roles by default.

## Mexican-Spanish vocabulary

- **Colonia** surfaces as-is in `Address.colonia` and
  `PostalCodeExpansion.colonias[]`. Code identifier remains
  English-lexically correct: `colonia` reads as an English word
  in every call site.
- **Municipio** maps to `Address.municipality`;
  **entidad federativa** maps to `Address.state`.
- **Código postal** maps to `Address.postalCode` (camelCase
  `postalCode`).
- **Remitente** / **destinatario** are not modelled here — they
  live on `Shipment.fromAddress` / `Shipment.toAddress` in the
  shipments module and snapshot the address book at purchase
  time.

## Non-goals

- International postal-code coverage beyond MX. The cache table
  is country-aware and ready for more data; the Phase 1 seed
  ships MX-only.
- Real-time geocoding. Phase 1 explicitly ships the no-op stub;
  the real provider is a task in Phase 3.
- Soft delete. Hard delete is correct here because historical
  shipments / quotes snapshot address data at purchase time.
- Bulk CSV import / export. The admin UI can iterate the CRUD
  API; bulk import lands with the shipments-import feature.
