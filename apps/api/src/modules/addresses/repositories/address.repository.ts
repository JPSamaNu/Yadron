/**
 * `AddressRepository` — tenant-scoped read/write surface over the
 * `address` table (task 17.1).
 *
 * Design refs:
 *   - §1.8 — tenant-scoped tables are accessed through the
 *     `TenantScope` helper; direct Prisma reads on scoped tables
 *     are a lint error.
 *   - §3.2 — the `addresses` module owns the per-account address
 *     book; every read composes the caller's resolved `DataScope`.
 *
 * Requirement refs:
 *   - 6.1 — addresses are per-account, named. `(accountId, name)`
 *     uniqueness enforced by the DB.
 *   - 6.4 — every row carries the minimum shape required by
 *     `ICarrierAdapter.QuoteInput`.
 *   - 5.8 / 5.9 — tenant-scoped reads via `TenantScope.buildWhereFragment`;
 *     cross-tenant reads return no rows.
 *
 * The repository surfaces the data-layer primitives the service
 * orchestrates; policy (default-flag flipping, postal-code
 * expansion, geocoding) lives in {@link AddressService}.
 */

import { Injectable } from '@nestjs/common';
import { Prisma, type Address as PrismaAddress } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  TenantScope,
  type DataScopedPrincipal,
} from '../../permissions/repositories/tenant-scoped.repository';

import type { Address } from '../domain/address-types';

/**
 * Structural subset of `Prisma.TransactionClient` the repository
 * accepts — keeps the external surface narrow so callers pass
 * either the ambient `PrismaService` or a `$transaction` client
 * without importing the full Prisma model surface.
 */
type TxClient = Pick<Prisma.TransactionClient, 'address'>;

const ADDRESS_SELECT = {
  id: true,
  accountId: true,
  name: true,
  recipientName: true,
  companyName: true,
  phone: true,
  email: true,
  street: true,
  numExt: true,
  numInt: true,
  colonia: true,
  municipality: true,
  state: true,
  postalCode: true,
  countryCode: true,
  notes: true,
  isDefault: true,
  latitude: true,
  longitude: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.AddressSelect;

function toAddress(
  row: Pick<PrismaAddress, keyof typeof ADDRESS_SELECT>,
): Address {
  return {
    id: row.id,
    accountId: row.accountId,
    name: row.name,
    recipientName: row.recipientName,
    companyName: row.companyName,
    phone: row.phone,
    email: row.email,
    street: row.street,
    numExt: row.numExt,
    numInt: row.numInt,
    colonia: row.colonia,
    municipality: row.municipality,
    state: row.state,
    postalCode: row.postalCode,
    countryCode: row.countryCode,
    notes: row.notes,
    isDefault: row.isDefault,
    latitude: row.latitude === null ? null : row.latitude.toString(),
    longitude: row.longitude === null ? null : row.longitude.toString(),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Input for {@link AddressRepository.create}. */
export interface InsertAddressInput {
  readonly accountId: string;
  readonly name: string;
  readonly recipientName: string;
  readonly companyName: string | null;
  readonly phone: string;
  readonly email: string | null;
  readonly street: string;
  readonly numExt: string;
  readonly numInt: string | null;
  readonly colonia: string;
  readonly municipality: string;
  readonly state: string;
  readonly postalCode: string;
  readonly countryCode: string;
  readonly notes: string | null;
  readonly isDefault: boolean;
  readonly latitude: string | null;
  readonly longitude: string | null;
}

/** Input for {@link AddressRepository.update}. */
export interface UpdateAddressRow {
  readonly name?: string;
  readonly recipientName?: string;
  readonly companyName?: string | null;
  readonly phone?: string;
  readonly email?: string | null;
  readonly street?: string;
  readonly numExt?: string;
  readonly numInt?: string | null;
  readonly colonia?: string;
  readonly municipality?: string;
  readonly state?: string;
  readonly postalCode?: string;
  readonly countryCode?: string;
  readonly notes?: string | null;
  readonly isDefault?: boolean;
  readonly latitude?: string | null;
  readonly longitude?: string | null;
}

@Injectable()
export class AddressRepository {
  private readonly tenantScope = new TenantScope();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * List addresses within the caller's resolved {@link DataScope}.
   * `OWN` / `ACCOUNT` both collapse to `accountId = principal.accountId`;
   * `SUBTREE` walks ltree to enumerate descendant accounts; `GLOBAL`
   * returns every address.
   */
  async list(
    principal: DataScopedPrincipal,
  ): Promise<readonly Address[]> {
    if (principal.dataScope === 'SUBTREE') {
      const subtree = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "account"
        WHERE "path" <@ text2ltree(${principal.tenantRootId.replace(/-/g, '_')})
      `;
      const accountIds = subtree.map((r) => r.id);
      if (accountIds.length === 0) return [];
      const rows = await this.prisma.address.findMany({
        where: { accountId: { in: accountIds } },
        select: ADDRESS_SELECT,
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
      });
      return rows.map(toAddress);
    }

    const fragment = this.tenantScope.buildWhereFragment(principal);
    const where: Prisma.AddressWhereInput = {};
    if (fragment.accountId !== undefined) {
      where.accountId = fragment.accountId;
    }
    const rows = await this.prisma.address.findMany({
      where,
      select: ADDRESS_SELECT,
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
    return rows.map(toAddress);
  }

  /**
   * Fetch a single address by id, returning `null` when the row
   * does not exist OR lives outside the caller's tenant scope.
   * Cross-tenant reads never leak row existence.
   */
  async findById(
    id: string,
    principal: DataScopedPrincipal,
  ): Promise<Address | null> {
    const row = await this.prisma.address.findUnique({
      where: { id },
      select: ADDRESS_SELECT,
    });
    if (row === null) return null;

    switch (principal.dataScope) {
      case 'OWN':
      case 'ACCOUNT':
        if (row.accountId !== principal.accountId) return null;
        break;
      case 'SUBTREE': {
        // `SUBTREE` reads need to confirm the owning account sits
        // within the principal's tenant root. Cheaper than a second
        // query: the Prisma `account` row carries `tenantRootId`.
        const owner = await this.prisma.account.findUnique({
          where: { id: row.accountId },
          select: { tenantRootId: true },
        });
        if (owner === null) return null;
        if (owner.tenantRootId !== principal.tenantRootId) return null;
        break;
      }
      case 'GLOBAL':
        break;
    }
    return toAddress(row);
  }

  /**
   * Listing scoped to a specific account id (used by
   * `AddressService.findByAccount`). The caller's tenant-scope
   * check should run before this call — the repository only
   * enforces the account filter.
   */
  async findByAccount(
    accountId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly Address[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.address.findMany({
      where: { accountId },
      select: ADDRESS_SELECT,
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
    return rows.map(toAddress);
  }

  /**
   * Fetch the (unique) `(accountId, name)` pair — used by the
   * service before `create` / rename to surface a descriptive
   * conflict rather than a raw PG unique-constraint failure.
   */
  async findByAccountAndName(
    accountId: string,
    name: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Address | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.address.findUnique({
      where: { accountId_name: { accountId, name } },
      select: ADDRESS_SELECT,
    });
    return row === null ? null : toAddress(row);
  }

  async create(
    input: InsertAddressInput,
    tx?: Prisma.TransactionClient,
  ): Promise<Address> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.address.create({
      data: {
        account: { connect: { id: input.accountId } },
        name: input.name,
        recipientName: input.recipientName,
        companyName: input.companyName,
        phone: input.phone,
        email: input.email,
        street: input.street,
        numExt: input.numExt,
        numInt: input.numInt,
        colonia: input.colonia,
        municipality: input.municipality,
        state: input.state,
        postalCode: input.postalCode,
        countryCode: input.countryCode,
        notes: input.notes,
        isDefault: input.isDefault,
        latitude: input.latitude,
        longitude: input.longitude,
      },
      select: ADDRESS_SELECT,
    });
    return toAddress(row);
  }

  async update(
    id: string,
    patch: UpdateAddressRow,
    tx?: Prisma.TransactionClient,
  ): Promise<Address> {
    const client = (tx ?? this.prisma) as TxClient;
    const data: Prisma.AddressUpdateInput = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.recipientName !== undefined) data.recipientName = patch.recipientName;
    if (patch.companyName !== undefined) data.companyName = patch.companyName;
    if (patch.phone !== undefined) data.phone = patch.phone;
    if (patch.email !== undefined) data.email = patch.email;
    if (patch.street !== undefined) data.street = patch.street;
    if (patch.numExt !== undefined) data.numExt = patch.numExt;
    if (patch.numInt !== undefined) data.numInt = patch.numInt;
    if (patch.colonia !== undefined) data.colonia = patch.colonia;
    if (patch.municipality !== undefined) data.municipality = patch.municipality;
    if (patch.state !== undefined) data.state = patch.state;
    if (patch.postalCode !== undefined) data.postalCode = patch.postalCode;
    if (patch.countryCode !== undefined) data.countryCode = patch.countryCode;
    if (patch.notes !== undefined) data.notes = patch.notes;
    if (patch.isDefault !== undefined) data.isDefault = patch.isDefault;
    if (patch.latitude !== undefined) data.latitude = patch.latitude;
    if (patch.longitude !== undefined) data.longitude = patch.longitude;

    const row = await client.address.update({
      where: { id },
      data,
      select: ADDRESS_SELECT,
    });
    return toAddress(row);
  }

  async delete(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.address.delete({ where: { id } });
  }

  /**
   * Clear the `isDefault` flag on every row in the account except
   * the one identified by `exceptId`. Called inside the same
   * transaction as a `setDefault` so the account ends up with a
   * single default.
   */
  async clearDefaultExcept(
    accountId: string,
    exceptId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.address.updateMany({
      where: {
        accountId,
        isDefault: true,
        NOT: { id: exceptId },
      },
      data: { isDefault: false },
    });
  }
}
