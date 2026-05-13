/**
 * `AddressService` — orchestrator for the per-account address book
 * (task 17.1).
 *
 * Design refs:
 *   - §3.2 — `addresses` module public API (CRUD + postal-code
 *     expansion + geocoding stub).
 *   - §3.5 — every mutating call writes its audit row in the same
 *     `$transaction` as the domain change; a rollback takes the
 *     audit with it.
 *
 * Requirement refs:
 *   - 6.1 — per-account, named addresses.
 *   - 6.2 / 6.3 — postal-code expansion via {@link PostalCodeService}.
 *   - 6.4 — every persisted row carries the minimum
 *     `ICarrierAdapter.QuoteInput` shape (enforced by the DTO +
 *     the NOT NULL columns in the DB).
 *   - 6.5 — optional lat/lng via the {@link IGeocoder} port
 *     (Phase 1 `StubGeocoder` returns `null`).
 */

import { Inject, Injectable } from '@nestjs/common';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';

import type {
  Address,
  CreateAddressInput,
  CreateAddressOutput,
  PostalCodeExpansion,
  UpdateAddressInput,
} from '../domain/address-types';
import {
  AddressNameConflictError,
  AddressNotFoundError,
} from '../domain/errors';
import { GEOCODER, type IGeocoder } from '../domain/geocoder.port';
import { AddressRepository } from '../repositories/address.repository';
import type { UpdateAddressRow } from '../repositories/address.repository';

import { PostalCodeService } from './postal-code.service';

@Injectable()
export class AddressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: AddressRepository,
    private readonly postalCodes: PostalCodeService,
    private readonly audit: AuditLoggerService,
    @Inject(GEOCODER) private readonly geocoder: IGeocoder,
  ) {}

  /**
   * Create a new address under `accountId`.
   *
   * Flow:
   *   1. Pre-check `(accountId, name)` uniqueness so the conflict
   *      surfaces as {@link AddressNameConflictError} rather than a
   *      raw Prisma constraint failure.
   *   2. Expand the postal code (requirement 6.2 / 6.3). When the
   *      code resolves and the caller left `municipality` / `state`
   *      blank, we fill them in from the cache. If the caller
   *      supplied explicit values we keep those — they might be
   *      correcting bad cache data.
   *   3. Attempt geocoding (requirement 6.5). The Phase 1
   *      `StubGeocoder` always returns `null`, so every row lands
   *      with NULL coordinates until Phase 3.
   *   4. Insert the row. If `isDefault: true`, flip any previously
   *      default row in the same transaction so the account ends
   *      up with exactly one default.
   *   5. Audit + return the row plus the postal-code expansion so
   *      the controller can surface `needsManualReview` to the UI.
   */
  async create(input: CreateAddressInput): Promise<CreateAddressOutput> {
    const expansion = await this.postalCodes.lookup(
      input.postalCode,
      input.countryCode,
    );

    // Fill blanks from the cache; never overwrite an explicit
    // caller value (they may be correcting bad cache data).
    const resolvedMunicipality =
      input.municipality?.trim() ||
      expansion.municipality ||
      '';
    const resolvedState = input.state?.trim() || expansion.state || '';
    const resolvedColonia = this.resolveColonia(input.colonia, expansion);

    const geocoded = await this.geocoder.geocode({
      countryCode: input.countryCode,
      postalCode: input.postalCode,
      ...(input.street !== undefined ? { street: input.street } : {}),
      ...(input.numExt !== undefined ? { numExt: input.numExt } : {}),
      ...(resolvedColonia !== '' ? { colonia: resolvedColonia } : {}),
      ...(resolvedMunicipality !== ''
        ? { municipality: resolvedMunicipality }
        : {}),
      ...(resolvedState !== '' ? { state: resolvedState } : {}),
    });

    return this.prisma.$transaction(async (tx) => {
      const existing = await this.repo.findByAccountAndName(
        input.accountId,
        input.name,
        tx,
      );
      if (existing !== null) {
        throw new AddressNameConflictError(
          `Address name "${input.name}" already exists in this account.`,
          { accountId: input.accountId, name: input.name },
        );
      }

      const address = await this.repo.create(
        {
          accountId: input.accountId,
          name: input.name,
          recipientName: input.recipientName,
          companyName: input.companyName ?? null,
          phone: input.phone,
          email: input.email ?? null,
          street: input.street,
          numExt: input.numExt,
          numInt: input.numInt ?? null,
          colonia: resolvedColonia,
          municipality: resolvedMunicipality,
          state: resolvedState,
          postalCode: input.postalCode,
          countryCode: input.countryCode.toUpperCase(),
          notes: input.notes ?? null,
          isDefault: input.isDefault ?? false,
          latitude: geocoded?.latitude ?? null,
          longitude: geocoded?.longitude ?? null,
        },
        tx,
      );

      if (address.isDefault) {
        await this.repo.clearDefaultExcept(address.accountId, address.id, tx);
      }

      await this.audit.log(
        {
          action: 'address.create',
          targetType: 'Address',
          targetId: address.id,
          accountId: address.accountId,
          after: this.snapshot(address),
          ...(input.actorUserId !== undefined
            ? { actorUserId: input.actorUserId }
            : {}),
        },
        tx,
      );

      return { address, postalCodeExpansion: expansion };
    });
  }

  /**
   * Fetch a single address by id — returns `null` when the row
   * does not exist or lives outside the caller's tenant scope.
   * The repository handles the scope check; the service exposes a
   * throwing variant for call sites that expect the row to exist.
   */
  async findById(
    id: string,
    principal: import('../../permissions/repositories/tenant-scoped.repository').DataScopedPrincipal,
  ): Promise<Address | null> {
    return this.repo.findById(id, principal);
  }

  /**
   * Throwing variant of {@link findById}. Used by update/delete
   * paths that need the row as a precondition.
   */
  async findByIdOrThrow(
    id: string,
    principal: import('../../permissions/repositories/tenant-scoped.repository').DataScopedPrincipal,
  ): Promise<Address> {
    const row = await this.repo.findById(id, principal);
    if (row === null) {
      throw new AddressNotFoundError(`Address ${id} not found.`);
    }
    return row;
  }

  /** List every address owned by `accountId`. */
  async findByAccount(accountId: string): Promise<readonly Address[]> {
    return this.repo.findByAccount(accountId);
  }

  /** List addresses the caller is allowed to see (scope-aware). */
  async list(
    principal: import('../../permissions/repositories/tenant-scoped.repository').DataScopedPrincipal,
  ): Promise<readonly Address[]> {
    return this.repo.list(principal);
  }

  /**
   * Patch an existing address. PATCH semantics: only the fields
   * the caller sent are touched. When `postalCode` is updated,
   * the service re-runs postal-code expansion. When the patch
   * sets `isDefault: true`, previous defaults are cleared in the
   * same transaction.
   */
  async update(
    id: string,
    patch: UpdateAddressInput,
    principal: import('../../permissions/repositories/tenant-scoped.repository').DataScopedPrincipal,
  ): Promise<CreateAddressOutput> {
    const before = await this.findByIdOrThrow(id, principal);

    // Re-expand when postal code changed. Otherwise return the
    // "unknown code" shape so the controller does not falsely
    // claim the prior expansion is still authoritative.
    const nextPostal = patch.postalCode ?? before.postalCode;
    const nextCountry = patch.countryCode ?? before.countryCode;
    const expansion =
      patch.postalCode !== undefined || patch.countryCode !== undefined
        ? await this.postalCodes.lookup(nextPostal, nextCountry)
        : ({
            colonias: [],
            municipality: null,
            state: null,
            needsManualReview: false,
          } satisfies PostalCodeExpansion);

    const geocodeRequested =
      patch.postalCode !== undefined ||
      patch.street !== undefined ||
      patch.numExt !== undefined ||
      patch.municipality !== undefined ||
      patch.state !== undefined ||
      patch.countryCode !== undefined;

    const geocoded = geocodeRequested
      ? await this.geocoder.geocode({
          countryCode: nextCountry,
          postalCode: nextPostal,
          street: patch.street ?? before.street,
          numExt: patch.numExt ?? before.numExt,
          colonia: patch.colonia ?? before.colonia,
          municipality: patch.municipality ?? before.municipality,
          state: patch.state ?? before.state,
        })
      : null;

    return this.prisma.$transaction(async (tx) => {
      // Re-check name uniqueness on rename. Only fire when the
      // caller actually changed the name — the lookup would
      // otherwise match the row itself.
      if (patch.name !== undefined && patch.name !== before.name) {
        const conflict = await this.repo.findByAccountAndName(
          before.accountId,
          patch.name,
          tx,
        );
        if (conflict !== null) {
          throw new AddressNameConflictError(
            `Address name "${patch.name}" already exists in this account.`,
            { accountId: before.accountId, name: patch.name },
          );
        }
      }

      // Build a mutable patch record; the repository accepts a
      // readonly-shaped input but we need incremental assignment
      // here. The repository copies each field into a Prisma
      // update payload internally.
      const patchRow: {
        -readonly [K in keyof UpdateAddressRow]: UpdateAddressRow[K];
      } = {};
      if (patch.name !== undefined) patchRow.name = patch.name;
      if (patch.recipientName !== undefined) patchRow.recipientName = patch.recipientName;
      if (patch.companyName !== undefined) patchRow.companyName = patch.companyName;
      if (patch.phone !== undefined) patchRow.phone = patch.phone;
      if (patch.email !== undefined) patchRow.email = patch.email;
      if (patch.street !== undefined) patchRow.street = patch.street;
      if (patch.numExt !== undefined) patchRow.numExt = patch.numExt;
      if (patch.numInt !== undefined) patchRow.numInt = patch.numInt;
      if (patch.colonia !== undefined) patchRow.colonia = patch.colonia;
      if (patch.municipality !== undefined) patchRow.municipality = patch.municipality;
      if (patch.state !== undefined) patchRow.state = patch.state;
      if (patch.postalCode !== undefined) patchRow.postalCode = patch.postalCode;
      if (patch.countryCode !== undefined) patchRow.countryCode = patch.countryCode.toUpperCase();
      if (patch.notes !== undefined) patchRow.notes = patch.notes;
      if (patch.isDefault !== undefined) patchRow.isDefault = patch.isDefault;
      if (geocoded !== null) {
        patchRow.latitude = geocoded.latitude;
        patchRow.longitude = geocoded.longitude;
      } else if (geocodeRequested) {
        // Re-geocoding was warranted but the provider returned
        // null — clear stale coordinates so downstream callers
        // don't act on pre-move data.
        patchRow.latitude = null;
        patchRow.longitude = null;
      }

      const after = await this.repo.update(id, patchRow, tx);

      if (patch.isDefault === true) {
        await this.repo.clearDefaultExcept(after.accountId, after.id, tx);
      }

      await this.audit.log(
        {
          action: 'address.update',
          targetType: 'Address',
          targetId: after.id,
          accountId: after.accountId,
          before: this.snapshot(before),
          after: this.snapshot(after),
          ...(patch.actorUserId !== undefined
            ? { actorUserId: patch.actorUserId }
            : {}),
        },
        tx,
      );

      return { address: after, postalCodeExpansion: expansion };
    });
  }

  /**
   * Delete an address. A hard delete is appropriate here — the
   * row is user-managed reference data; shipments and quotes
   * snapshot `to`/`from` at the time of purchase, so they are
   * unaffected by a later address deletion.
   */
  async delete(
    id: string,
    principal: import('../../permissions/repositories/tenant-scoped.repository').DataScopedPrincipal,
    actorUserId?: string,
  ): Promise<void> {
    const before = await this.findByIdOrThrow(id, principal);
    await this.prisma.$transaction(async (tx) => {
      await this.repo.delete(id, tx);
      await this.audit.log(
        {
          action: 'address.delete',
          targetType: 'Address',
          targetId: id,
          accountId: before.accountId,
          before: this.snapshot(before),
          ...(actorUserId !== undefined ? { actorUserId } : {}),
        },
        tx,
      );
    });
  }

  /**
   * Mark `id` as the account's default address, clearing the flag
   * on every other row in the same account. Idempotent: calling
   * twice on the same id leaves the DB unchanged.
   */
  async setDefault(
    id: string,
    principal: import('../../permissions/repositories/tenant-scoped.repository').DataScopedPrincipal,
    actorUserId?: string,
  ): Promise<Address> {
    const before = await this.findByIdOrThrow(id, principal);
    return this.prisma.$transaction(async (tx) => {
      const after = before.isDefault
        ? before
        : await this.repo.update(id, { isDefault: true }, tx);
      await this.repo.clearDefaultExcept(before.accountId, id, tx);

      // Only audit when the state actually changed — avoids
      // filling the log with no-op calls.
      if (!before.isDefault) {
        await this.audit.log(
          {
            action: 'address.update',
            targetType: 'Address',
            targetId: id,
            accountId: before.accountId,
            before: this.snapshot(before),
            after: this.snapshot(after),
            ...(actorUserId !== undefined ? { actorUserId } : {}),
          },
          tx,
        );
      }
      return after;
    });
  }

  /**
   * Build a stable JSON snapshot for audit `before` / `after`
   * payloads. Pulled out of the call sites so every mutating path
   * serializes the same subset.
   */
  private snapshot(address: Address): Record<string, unknown> {
    return {
      id: address.id,
      accountId: address.accountId,
      name: address.name,
      recipientName: address.recipientName,
      companyName: address.companyName,
      phone: address.phone,
      email: address.email,
      street: address.street,
      numExt: address.numExt,
      numInt: address.numInt,
      colonia: address.colonia,
      municipality: address.municipality,
      state: address.state,
      postalCode: address.postalCode,
      countryCode: address.countryCode,
      notes: address.notes,
      isDefault: address.isDefault,
      latitude: address.latitude,
      longitude: address.longitude,
    };
  }

  /**
   * Resolve the colonia value for a freshly-created address.
   *
   * If the caller supplied one, always use it — the UI may have
   * let them pick from the expansion list or enter a value not in
   * the cache. Otherwise, if the cache holds a single colonia for
   * the code, fall through to that value. If the cache is empty
   * or returns multiple colonias with no explicit pick, the row
   * lands with an empty colonia and the caller will see
   * `needsManualReview: true`.
   */
  private resolveColonia(
    supplied: string | undefined,
    expansion: PostalCodeExpansion,
  ): string {
    const trimmed = supplied?.trim() ?? '';
    if (trimmed !== '') return trimmed;
    if (expansion.colonias.length === 1) {
      const first = expansion.colonias[0];
      if (first !== undefined) return first;
    }
    return '';
  }
}
