/**
 * `MarginPolicyService` — CRUD orchestration for the
 * `margin_policy` table (task 19.1).
 *
 * Design refs:
 *   - §3.3 — carrier-level margin policies sit below every
 *     override layer; edits invalidate the tenant-wide cache
 *     marker on the resolver.
 *   - §3.5 — every mutation writes its audit row in the same
 *     `$transaction` as the domain change.
 *
 * Requirement refs:
 *   - 15.6 — `PERCENT` / `FLAT` / `TIERED` CRUD with tier-schema
 *     validation at the DTO layer.
 *   - 17.1 — edits emit audit entries keyed by the acting user.
 *   - 9.7 — cache invalidation bumps the tenant version.
 */

import { Injectable } from '@nestjs/common';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { NotFoundError } from '../../../errors/domain-error';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { CarrierCatalogService } from '../../carriers';

import type {
  CreateMarginPolicyInput,
  MarginPolicyRow,
  UpdateMarginPolicyPatch,
} from '../repositories/margin-policy.repository';
import { MarginPolicyRepository } from '../repositories/margin-policy.repository';

import { RateCacheService } from './rate-cache.service';

/** Input for `create` — tenant root is the cache-invalidation anchor. */
export interface CreateMarginPolicyServiceInput extends CreateMarginPolicyInput {
  readonly tenantRootId: string;
  readonly actorUserId?: string;
}

export interface UpdateMarginPolicyServiceInput {
  readonly patch: UpdateMarginPolicyPatch;
  readonly tenantRootId: string;
  readonly actorUserId?: string;
}

@Injectable()
export class MarginPolicyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: MarginPolicyRepository,
    private readonly carriers: CarrierCatalogService,
    private readonly audit: AuditLoggerService,
    private readonly cache: RateCacheService,
  ) {}

  async findById(id: string): Promise<MarginPolicyRow | null> {
    return this.repo.findById(id);
  }

  async findByIdOrThrow(id: string): Promise<MarginPolicyRow> {
    const row = await this.repo.findById(id);
    if (row === null) {
      throw new NotFoundError(`Margin policy ${id} not found.`);
    }
    return row;
  }

  async listByCarrier(carrierCatalogId: string): Promise<readonly MarginPolicyRow[]> {
    return this.repo.listByCarrier(carrierCatalogId);
  }

  async create(input: CreateMarginPolicyServiceInput): Promise<MarginPolicyRow> {
    // Validate the carrier exists before we open the transaction.
    const catalog = await this.carriers.findById(input.carrierCatalogId);
    if (catalog === null) {
      throw new NotFoundError(
        `Carrier catalog ${input.carrierCatalogId} not found.`,
      );
    }

    const row = await this.prisma.$transaction(async (tx) => {
      const created = await this.repo.create(
        {
          carrierCatalogId: input.carrierCatalogId,
          kind: input.kind,
          percent: input.percent,
          flatAmount: input.flatAmount,
          flatCurrency: input.flatCurrency,
          tiers: input.tiers,
          validFrom: input.validFrom,
          validTo: input.validTo,
          active: input.active,
        },
        tx,
      );
      await this.audit.log(
        {
          action: 'backoffice.rates.margin_policy.create',
          targetType: 'MarginPolicy',
          targetId: created.id,
          accountId: input.tenantRootId,
          after: snapshot(created),
          ...(input.actorUserId !== undefined
            ? { actorUserId: input.actorUserId }
            : {}),
        },
        tx,
      );
      return created;
    });

    await this.cache.bumpTenant(input.tenantRootId);
    return row;
  }

  async update(
    id: string,
    input: UpdateMarginPolicyServiceInput,
  ): Promise<MarginPolicyRow> {
    const before = await this.findByIdOrThrow(id);

    const row = await this.prisma.$transaction(async (tx) => {
      const after = await this.repo.update(id, input.patch, tx);
      await this.audit.log(
        {
          action: 'backoffice.rates.margin_policy.update',
          targetType: 'MarginPolicy',
          targetId: id,
          accountId: input.tenantRootId,
          before: snapshot(before),
          after: snapshot(after),
          ...(input.actorUserId !== undefined
            ? { actorUserId: input.actorUserId }
            : {}),
        },
        tx,
      );
      return after;
    });

    await this.cache.bumpTenant(input.tenantRootId);
    return row;
  }

  async delete(
    id: string,
    tenantRootId: string,
    actorUserId?: string,
  ): Promise<void> {
    const before = await this.findByIdOrThrow(id);
    await this.prisma.$transaction(async (tx) => {
      await this.repo.delete(id, tx);
      await this.audit.log(
        {
          action: 'backoffice.rates.margin_policy.delete',
          targetType: 'MarginPolicy',
          targetId: id,
          accountId: tenantRootId,
          before: snapshot(before),
          ...(actorUserId !== undefined ? { actorUserId } : {}),
        },
        tx,
      );
    });
    await this.cache.bumpTenant(tenantRootId);
  }
}

function snapshot(row: MarginPolicyRow): Record<string, unknown> {
  return {
    id: row.id,
    carrierCatalogId: row.carrierCatalogId,
    kind: row.kind,
    percent: row.percent,
    flatAmount: row.flatAmount,
    flatCurrency: row.flatCurrency,
    tiers: row.tiers,
    validFrom: row.validFrom.toISOString(),
    validTo: row.validTo?.toISOString() ?? null,
    active: row.active,
  };
}
