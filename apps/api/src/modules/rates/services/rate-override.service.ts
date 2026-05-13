/**
 * `RateOverrideService` — CRUD orchestration for the three rate-
 * override tables (task 19.5).
 *
 * Design refs:
 *   - §3.3 — user / group / account overrides share shape and
 *     resolution semantics; the service fans out cache
 *     invalidation per-target type.
 *   - §3.5 — every mutation lands audit log + domain write inside
 *     one `$transaction`.
 *
 * Requirement refs:
 *   - 9.1 / 15.7 — per-user, per-group, per-account override CRUD.
 *   - 9.7 — writes invalidate the affected user(s) on the next
 *     request via `RateCacheService.bumpUser` /
 *     `RateCacheService.bumpUsers` / `RateCacheService.bumpTenant`.
 *   - 17.1 — edits emit an audit entry.
 */

import { Injectable } from '@nestjs/common';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { NotFoundError } from '../../../errors/domain-error';
import { PrismaService } from '../../../infra/prisma/prisma.service';

import type {
  CreateOverrideInput,
  RateOverrideRecord,
  RateOverrideTarget,
  UpdateOverridePatch,
} from '../domain/rate-override-types';
import { RateOverrideRepository } from '../repositories/rate-override.repository';

import { RateCacheService } from './rate-cache.service';

export type CreateOverrideServiceInput = CreateOverrideInput & {
  readonly tenantRootId: string;
  readonly actorUserId?: string;
};

export interface UpdateOverrideServiceInput {
  readonly target: RateOverrideTarget;
  readonly patch: UpdateOverridePatch;
  readonly tenantRootId: string;
  readonly actorUserId?: string;
}

export interface DeleteOverrideServiceInput {
  readonly target: RateOverrideTarget;
  readonly tenantRootId: string;
  readonly actorUserId?: string;
}

@Injectable()
export class RateOverrideService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: RateOverrideRepository,
    private readonly audit: AuditLoggerService,
    private readonly cache: RateCacheService,
  ) {}

  async findById(
    target: RateOverrideTarget,
    id: string,
  ): Promise<RateOverrideRecord | null> {
    return this.repo.findById(target, id);
  }

  async findByIdOrThrow(
    target: RateOverrideTarget,
    id: string,
  ): Promise<RateOverrideRecord> {
    const row = await this.repo.findById(target, id);
    if (row === null) {
      throw new NotFoundError(
        `${target} rate override ${id} not found.`,
      );
    }
    return row;
  }

  async listByTarget(
    target: RateOverrideTarget,
    targetId: string,
  ): Promise<readonly RateOverrideRecord[]> {
    return this.repo.listByTarget(target, targetId);
  }

  async create(input: CreateOverrideServiceInput): Promise<RateOverrideRecord> {
    const { actorUserId, tenantRootId, ...rest } = input;
    // Narrow the rest shape explicitly — the destructured rest
    // loses the discriminated-union shape in the compiler's view
    // under `exactOptionalPropertyTypes`, so we rebuild the
    // CreateOverrideInput by re-picking per target.
    const createInput: CreateOverrideInput =
      rest.target === 'USER'
        ? {
            target: 'USER',
            userId: rest.userId,
            carrierCatalogId: rest.carrierCatalogId,
            serviceCode: rest.serviceCode,
            kind: rest.kind,
            percent: rest.percent,
            flatAmount: rest.flatAmount,
            flatCurrency: rest.flatCurrency,
            tiers: rest.tiers,
            validFrom: rest.validFrom,
            validTo: rest.validTo,
            active: rest.active,
          }
        : rest.target === 'GROUP'
          ? {
              target: 'GROUP',
              userGroupId: rest.userGroupId,
              carrierCatalogId: rest.carrierCatalogId,
              serviceCode: rest.serviceCode,
              kind: rest.kind,
              percent: rest.percent,
              flatAmount: rest.flatAmount,
              flatCurrency: rest.flatCurrency,
              tiers: rest.tiers,
              validFrom: rest.validFrom,
              validTo: rest.validTo,
              active: rest.active,
            }
          : {
              target: 'ACCOUNT',
              accountId: rest.accountId,
              carrierCatalogId: rest.carrierCatalogId,
              serviceCode: rest.serviceCode,
              kind: rest.kind,
              percent: rest.percent,
              flatAmount: rest.flatAmount,
              flatCurrency: rest.flatCurrency,
              tiers: rest.tiers,
              validFrom: rest.validFrom,
              validTo: rest.validTo,
              active: rest.active,
            };

    const row = await this.prisma.$transaction(async (tx) => {
      const created = await this.repo.create(createInput, tx);
      await this.audit.log(
        {
          action: auditAction(createInput.target, 'create'),
          targetType: targetTypeOf(createInput.target),
          targetId: created.id,
          accountId: tenantRootId,
          after: snapshot(created),
          ...(actorUserId !== undefined ? { actorUserId } : {}),
        },
        tx,
      );
      return created;
    });

    await this.invalidate(row, tenantRootId);
    return row;
  }

  async update(
    id: string,
    input: UpdateOverrideServiceInput,
  ): Promise<RateOverrideRecord> {
    const before = await this.findByIdOrThrow(input.target, id);
    const { actorUserId, tenantRootId, target, patch } = input;

    const after = await this.prisma.$transaction(async (tx) => {
      const updated = await this.repo.update(target, id, patch, tx);
      await this.audit.log(
        {
          action: auditAction(target, 'update'),
          targetType: targetTypeOf(target),
          targetId: id,
          accountId: tenantRootId,
          before: snapshot(before),
          after: snapshot(updated),
          ...(actorUserId !== undefined ? { actorUserId } : {}),
        },
        tx,
      );
      return updated;
    });

    // Bump caches for both the previous target (in case the row
    // was effectively moved between users/groups) and the new one.
    // Today the API rejects target-id changes, so the two are the
    // same — the call is still cheap and correct.
    await this.invalidate(before, tenantRootId);
    await this.invalidate(after, tenantRootId);
    return after;
  }

  async delete(id: string, input: DeleteOverrideServiceInput): Promise<void> {
    const before = await this.findByIdOrThrow(input.target, id);
    const { actorUserId, tenantRootId, target } = input;

    await this.prisma.$transaction(async (tx) => {
      await this.repo.delete(target, id, tx);
      await this.audit.log(
        {
          action: auditAction(target, 'delete'),
          targetType: targetTypeOf(target),
          targetId: id,
          accountId: tenantRootId,
          before: snapshot(before),
          ...(actorUserId !== undefined ? { actorUserId } : {}),
        },
        tx,
      );
    });

    await this.invalidate(before, tenantRootId);
  }

  /**
   * Fan out cache invalidation depending on the row's target.
   *   - USER    → bump that user's version.
   *   - GROUP   → resolve group members and bump each.
   *   - ACCOUNT → bump the tenant-wide marker (the group of users
   *               affected is hard to narrow without the ltree
   *               walk; the tenant marker is cheap).
   */
  private async invalidate(
    row: RateOverrideRecord,
    tenantRootId: string,
  ): Promise<void> {
    switch (row.target) {
      case 'USER':
        await this.cache.bumpUser(row.userId);
        return;
      case 'GROUP': {
        const members = await this.prisma.userGroupMember.findMany({
          where: { userGroupId: row.userGroupId },
          select: { userId: true },
        });
        await this.cache.bumpUsers(members.map((m) => m.userId));
        return;
      }
      case 'ACCOUNT':
        await this.cache.bumpTenant(tenantRootId);
        return;
    }
  }
}

function auditAction(
  target: RateOverrideTarget,
  action: 'create' | 'update' | 'delete',
): string {
  const slug =
    target === 'USER'
      ? 'user_override'
      : target === 'GROUP'
        ? 'group_override'
        : 'account_override';
  return `backoffice.rates.${slug}.${action}`;
}

function targetTypeOf(target: RateOverrideTarget): string {
  return target === 'USER'
    ? 'UserRateOverride'
    : target === 'GROUP'
      ? 'GroupRateOverride'
      : 'AccountRateOverride';
}

function snapshot(row: RateOverrideRecord): Record<string, unknown> {
  const base: Record<string, unknown> = {
    id: row.id,
    target: row.target,
    carrierCatalogId: row.carrierCatalogId,
    serviceCode: row.serviceCode,
    kind: row.kind,
    percent: row.percent,
    flatAmount: row.flatAmount,
    flatCurrency: row.flatCurrency,
    tiers: row.tiers,
    validFrom: row.validFrom.toISOString(),
    validTo: row.validTo?.toISOString() ?? null,
    active: row.active,
  };
  if (row.target === 'USER') base['userId'] = row.userId;
  if (row.target === 'GROUP') base['userGroupId'] = row.userGroupId;
  if (row.target === 'ACCOUNT') base['accountId'] = row.accountId;
  return base;
}
