/**
 * `ShipmentRepository` — tenant-scoped read/write surface over the
 * `shipment` table (tasks 21.1 / 21.3 / 21.5 / 21.7 / 21.8).
 *
 * Design refs:
 *   - §1.8 — tenant-scoped tables are accessed through
 *     {@link TenantScope}; direct Prisma reads on scoped tables
 *     are a lint error.
 *   - §3.3 — the shipment workflow; the repository surfaces the
 *     data-layer primitives the service orchestrates (FSM
 *     enforcement, outbox emission, audit) and nothing else.
 *
 * Requirement refs:
 *   - 10.1 / 10.2 — CRUD surface for the Shipment FSM. The
 *     repository does NOT validate transitions; the service layer
 *     is the single enforcement point.
 *   - 5.8 / 5.9 / 5.10 — tenant scoping via
 *     {@link TenantScope.buildWhereFragment}; cross-tenant reads
 *     return no rows.
 */

import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type Shipment as PrismaShipment,
  ShipmentStatus as PrismaShipmentStatus,
} from '@prisma/client';

import { Money } from '../../../core/money/money';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  TenantScope,
  type DataScopedPrincipal,
  ltreeLabelForAccountId,
} from '../../permissions/repositories/tenant-scoped.repository';
import type {
  NormalizedAddress,
  PackageSpec,
} from '../../carriers';

import type {
  Shipment,
  ShipmentInsertInput,
  ShipmentStatus,
} from '../domain/shipment-types';

type TxClient = Pick<Prisma.TransactionClient, 'shipment'>;

const SHIPMENT_SELECT = {
  id: true,
  accountId: true,
  userId: true,
  status: true,
  quoteOptionId: true,
  carrierCode: true,
  carrierCatalogId: true,
  serviceCode: true,
  fromAddress: true,
  toAddress: true,
  packages: true,
  declaredValueAmount: true,
  declaredValueCurrency: true,
  costAmount: true,
  costCurrency: true,
  trackingNumber: true,
  failureReason: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.ShipmentSelect;

type ShipmentRow = Pick<PrismaShipment, keyof typeof SHIPMENT_SELECT>;

/**
 * Translate a Prisma `shipment` row into the module's public
 * {@link Shipment} shape. `Money` values are reconstructed from the
 * `(amount, currency)` column pair; address + package JSONB
 * columns round-trip through `JSON.parse`-ed typed shapes.
 */
function toShipment(row: ShipmentRow): Shipment {
  return {
    id: row.id,
    accountId: row.accountId,
    userId: row.userId,
    status: row.status as ShipmentStatus,
    quoteOptionId: row.quoteOptionId,
    carrierCode: row.carrierCode,
    carrierCatalogId: row.carrierCatalogId,
    serviceCode: row.serviceCode,
    fromAddress: row.fromAddress as unknown as NormalizedAddress,
    toAddress: row.toAddress as unknown as NormalizedAddress,
    packages: row.packages as unknown as readonly PackageSpec[],
    declaredValue: Money.of(
      decimalToMinor(row.declaredValueAmount.toString(), 2),
      row.declaredValueCurrency,
      2,
    ),
    cost: Money.of(
      decimalToMinor(row.costAmount.toString(), 2),
      row.costCurrency,
      2,
    ),
    trackingNumber: row.trackingNumber,
    failureReason: row.failureReason,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Translate Prisma's `Decimal#toString()` output into a `bigint` of
 * minor units. Duplicates the helper in the manual-rate adapter
 * base — kept local so the repository has no dependency on the
 * carriers module's private utilities.
 */
function decimalToMinor(value: string, scale: number): bigint {
  const trimmed = value.trim();
  const negative = trimmed.startsWith('-');
  const body = negative ? trimmed.slice(1) : trimmed;
  const [whole = '0', fraction = ''] = body.split('.');
  const truncated = fraction.slice(0, scale).padEnd(scale, '0');
  const digits = `${whole}${truncated}`.replace(/^0+(?=\d)/, '');
  const magnitude = BigInt(digits === '' ? '0' : digits);
  return negative ? -magnitude : magnitude;
}

/** Patch input accepted by {@link ShipmentRepository.update}. */
export interface UpdateShipmentRow {
  readonly status?: ShipmentStatus;
  readonly trackingNumber?: string | null;
  readonly failureReason?: string | null;
}

@Injectable()
export class ShipmentRepository {
  private readonly tenantScope = new TenantScope();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * List shipments visible to the caller under their resolved
   * {@link DataScope}. Ordered newest-first so the dashboard's
   * default view surfaces the most recent activity.
   */
  async list(
    principal: DataScopedPrincipal,
  ): Promise<readonly Shipment[]> {
    if (principal.dataScope === 'SUBTREE') {
      const subtree = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "account"
        WHERE "path" <@ text2ltree(${ltreeLabelForAccountId(principal.tenantRootId)})
      `;
      const accountIds = subtree.map((r) => r.id);
      if (accountIds.length === 0) return [];
      const rows = await this.prisma.shipment.findMany({
        where: { accountId: { in: accountIds } },
        select: SHIPMENT_SELECT,
        orderBy: { createdAt: 'desc' },
      });
      return rows.map(toShipment);
    }

    const fragment = this.tenantScope.buildWhereFragment(principal);
    const where: Prisma.ShipmentWhereInput = {};
    if (fragment.accountId !== undefined) where.accountId = fragment.accountId;
    if (fragment.ownerUserId !== undefined) where.userId = fragment.ownerUserId;

    const rows = await this.prisma.shipment.findMany({
      where,
      select: SHIPMENT_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toShipment);
  }

  /**
   * Fetch a single shipment by id. Returns `null` when the row
   * does not exist OR lives outside the caller's tenant scope.
   */
  async findById(
    id: string,
    principal: DataScopedPrincipal,
  ): Promise<Shipment | null> {
    const row = await this.prisma.shipment.findUnique({
      where: { id },
      select: SHIPMENT_SELECT,
    });
    if (row === null) return null;

    switch (principal.dataScope) {
      case 'OWN':
        if (row.accountId !== principal.accountId) return null;
        if (row.userId !== principal.userId) return null;
        break;
      case 'ACCOUNT':
        if (row.accountId !== principal.accountId) return null;
        break;
      case 'SUBTREE': {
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
    return toShipment(row);
  }

  /**
   * Unscoped lookup used by workers (outbox handlers, background
   * cron). Callers must guarantee they legitimately operate outside
   * the caller's tenant scope — typically because they ARE the
   * caller (background drainer).
   */
  async findByIdUnscoped(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Shipment | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.shipment.findUnique({
      where: { id },
      select: SHIPMENT_SELECT,
    });
    return row === null ? null : toShipment(row);
  }

  /**
   * Insert a new shipment row. The service layer sets `status` to
   * the initial state for the flow (typically `RESERVED_BALANCE`);
   * the repository does not validate transitions.
   */
  async insert(
    input: ShipmentInsertInput,
    tx?: Prisma.TransactionClient,
  ): Promise<Shipment> {
    const client = (tx ?? this.prisma) as TxClient;
    const declaredJson = input.declaredValue.toJSON();
    const costJson = input.cost.toJSON();
    const row = await client.shipment.create({
      data: {
        id: input.id,
        account: { connect: { id: input.accountId } },
        user: { connect: { id: input.userId } },
        status: input.status as PrismaShipmentStatus,
        quoteOptionId: input.quoteOptionId,
        carrierCode: input.carrierCode,
        carrierCatalog: { connect: { id: input.carrierCatalogId } },
        serviceCode: input.serviceCode,
        fromAddress: input.fromAddress as unknown as Prisma.InputJsonValue,
        toAddress: input.toAddress as unknown as Prisma.InputJsonValue,
        packages: input.packages as unknown as Prisma.InputJsonValue,
        declaredValueAmount: declaredJson.amount,
        declaredValueCurrency: declaredJson.currency,
        costAmount: costJson.amount,
        costCurrency: costJson.currency,
      },
      select: SHIPMENT_SELECT,
    });
    return toShipment(row);
  }

  /**
   * Patch a shipment's status / tracking / failure reason. The
   * service layer validates the FSM transition before calling
   * this method — the repository is unconditional.
   */
  async update(
    id: string,
    patch: UpdateShipmentRow,
    tx?: Prisma.TransactionClient,
  ): Promise<Shipment> {
    const client = (tx ?? this.prisma) as TxClient;
    const data: Prisma.ShipmentUpdateInput = {};
    if (patch.status !== undefined) data.status = patch.status as PrismaShipmentStatus;
    if (patch.trackingNumber !== undefined) data.trackingNumber = patch.trackingNumber;
    if (patch.failureReason !== undefined) data.failureReason = patch.failureReason;

    const row = await client.shipment.update({
      where: { id },
      data,
      select: SHIPMENT_SELECT,
    });
    return toShipment(row);
  }
}
