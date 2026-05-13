/**
 * `RateOverrideRepository` — single class fronting the three
 * override tables (`user_rate_override`, `group_rate_override`,
 * `account_rate_override`) via a `target` discriminator (task
 * 19.5).
 *
 * Design refs:
 *   - §3.3 — the three override layers share column shape and
 *     resolution semantics; keeping them behind one repository
 *     means the resolver walks a single surface instead of three
 *     parallel ones.
 *   - §1.18 — numeric columns travel as decimal strings (not
 *     Prisma's `Decimal`) so the service layer can feed them into
 *     `Money` constructors without precision loss.
 *
 * Requirement refs:
 *   - 9.1 — the resolver walks USER → GROUP → ACCOUNT overrides;
 *     this repository exposes `findActiveUserOverride`,
 *     `findActiveGroupOverride`, `findActiveAccountOverride`.
 *   - 15.7 — the backoffice UI CRUDs all three flavours through
 *     the same shape.
 *
 * Implementation note: Prisma's generated models for the three
 * override tables are structurally identical, but they are
 * *separate* types in the generated client — we cannot feed one
 * `create` into another table. The repository therefore routes
 * each operation to the model matching `target`, keeping the
 * projection and the Prisma `data` shapes centralised so new
 * fields land in one place.
 */

import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type AccountRateOverride as PrismaAccountRateOverride,
  type GroupRateOverride as PrismaGroupRateOverride,
  type MarginPolicyKind as PrismaMarginPolicyKind,
  type UserRateOverride as PrismaUserRateOverride,
} from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type { MarginPolicyKind } from '../domain/margin-policy-types';
import type {
  AccountRateOverride,
  CreateOverrideInput,
  GroupRateOverride,
  RateOverrideRecord,
  RateOverrideTarget,
  TierRowShape,
  UpdateOverridePatch,
  UserRateOverride,
} from '../domain/rate-override-types';

/** Common projection across the three override tables. */
const OVERRIDE_SELECT = {
  id: true,
  carrierCatalogId: true,
  serviceCode: true,
  kind: true,
  percent: true,
  flatAmount: true,
  flatCurrency: true,
  tiers: true,
  validFrom: true,
  validTo: true,
  active: true,
  createdAt: true,
} as const;

type UserTxClient = Pick<Prisma.TransactionClient, 'userRateOverride'>;
type GroupTxClient = Pick<Prisma.TransactionClient, 'groupRateOverride'>;
type AccountTxClient = Pick<Prisma.TransactionClient, 'accountRateOverride'>;

type PrismaUserRow = Pick<
  PrismaUserRateOverride,
  keyof typeof OVERRIDE_SELECT | 'userId'
>;
type PrismaGroupRow = Pick<
  PrismaGroupRateOverride,
  keyof typeof OVERRIDE_SELECT | 'userGroupId'
>;
type PrismaAccountRow = Pick<
  PrismaAccountRateOverride,
  keyof typeof OVERRIDE_SELECT | 'accountId'
>;

function commonFields(
  r:
    | PrismaUserRateOverride
    | PrismaGroupRateOverride
    | PrismaAccountRateOverride,
): Omit<UserRateOverride, 'target' | 'userId'> {
  return {
    id: r.id,
    carrierCatalogId: r.carrierCatalogId,
    serviceCode: r.serviceCode,
    kind: r.kind as MarginPolicyKind,
    percent: r.percent === null ? null : r.percent.toString(),
    flatAmount: r.flatAmount === null ? null : r.flatAmount.toString(),
    flatCurrency: r.flatCurrency,
    tiers: parseTiers(r.tiers),
    validFrom: r.validFrom,
    validTo: r.validTo,
    active: r.active,
    createdAt: r.createdAt,
  };
}

function toUser(row: PrismaUserRow): UserRateOverride {
  return {
    target: 'USER',
    userId: row.userId,
    ...commonFields(row as PrismaUserRateOverride),
  };
}

function toGroup(row: PrismaGroupRow): GroupRateOverride {
  return {
    target: 'GROUP',
    userGroupId: row.userGroupId,
    ...commonFields(row as PrismaGroupRateOverride),
  };
}

function toAccount(row: PrismaAccountRow): AccountRateOverride {
  return {
    target: 'ACCOUNT',
    accountId: row.accountId,
    ...commonFields(row as PrismaAccountRateOverride),
  };
}

function parseTiers(
  value: Prisma.JsonValue | null,
): readonly TierRowShape[] | null {
  if (value === null) return null;
  if (!Array.isArray(value)) return null;
  const out: TierRowShape[] = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry))
      continue;
    const rec = entry as Record<string, unknown>;
    const weightMaxKg = rec['weightMaxKg'];
    const amount = rec['amount'];
    const currency = rec['currency'];
    if (
      typeof weightMaxKg !== 'number' ||
      typeof amount !== 'string' ||
      typeof currency !== 'string'
    ) {
      continue;
    }
    out.push({ weightMaxKg, amount, currency });
  }
  return Object.freeze(out);
}

function serializeTiers(
  tiers: readonly TierRowShape[] | null,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (tiers === null) return Prisma.JsonNull;
  return tiers.map((t) => ({
    weightMaxKg: t.weightMaxKg,
    amount: t.amount,
    currency: t.currency,
  }));
}

function toPrismaKind(kind: MarginPolicyKind): PrismaMarginPolicyKind {
  return kind as PrismaMarginPolicyKind;
}

/**
 * Combined active-validity predicate used across every lookup:
 * `active = true AND validFrom <= at AND (validTo IS NULL OR
 * validTo > at)`. The OR / validFrom / validTo clauses pass
 * through to Prisma unchanged — separate helpers per table would
 * be duplicate code with zero benefit.
 */
function activeAt(
  at: Date,
  carrierCatalogId: string,
  serviceCode: string | null,
):
  | Prisma.UserRateOverrideWhereInput
  | Prisma.GroupRateOverrideWhereInput
  | Prisma.AccountRateOverrideWhereInput {
  return {
    carrierCatalogId,
    active: true,
    validFrom: { lte: at },
    // NULL serviceCode on the override row acts as a wildcard that
    // covers every service; explicit service codes on the override
    // match only the exact request.
    OR: [
      { validTo: null },
      { validTo: { gt: at } },
    ],
    AND: [
      {
        OR: [
          { serviceCode: null },
          { serviceCode: serviceCode },
        ],
      },
    ],
  };
}

@Injectable()
export class RateOverrideRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ---- Resolver reads ----------------------------------------------------

  /**
   * Find the active user override (if any) for the resolution
   * context. Returns `null` when no row matches; the resolver
   * falls through to the group layer.
   */
  async findActiveUserOverride(
    userId: string,
    carrierCatalogId: string,
    serviceCode: string | null,
    at: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<UserRateOverride | null> {
    const client = (tx ?? this.prisma) as UserTxClient;
    const row = await client.userRateOverride.findFirst({
      where: {
        userId,
        ...(activeAt(at, carrierCatalogId, serviceCode) as Prisma.UserRateOverrideWhereInput),
      },
      // Tie-break: most recently created wins. Matches the
      // "most recent wins" rule for GROUP in requirement 9.1.2;
      // applying it to USER too keeps the rule uniform.
      orderBy: [{ createdAt: 'desc' }],
      select: { ...OVERRIDE_SELECT, userId: true },
    });
    return row === null ? null : toUser(row);
  }

  /**
   * Walk every group the user belongs to and return the
   * most-recently-created active override across those groups
   * (requirement 9.1.2). The user-group membership join happens
   * inside Prisma via the `userGroupId IN (...)` filter; the
   * group-id list is passed as a parameter.
   */
  async findActiveGroupOverride(
    userGroupIds: readonly string[],
    carrierCatalogId: string,
    serviceCode: string | null,
    at: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<GroupRateOverride | null> {
    if (userGroupIds.length === 0) return null;
    const client = (tx ?? this.prisma) as GroupTxClient;
    const row = await client.groupRateOverride.findFirst({
      where: {
        userGroupId: { in: [...userGroupIds] },
        ...(activeAt(at, carrierCatalogId, serviceCode) as Prisma.GroupRateOverrideWhereInput),
      },
      orderBy: [{ createdAt: 'desc' }],
      select: { ...OVERRIDE_SELECT, userGroupId: true },
    });
    return row === null ? null : toGroup(row);
  }

  /**
   * Walk `accountIds` (nearest-ancestor-first) and return the
   * first active override. Requirement 9.1.3 — the nearest
   * ancestor wins, so the caller supplies the ancestor list in
   * that order and we take the first match.
   *
   * Implementation runs one index-seek per ancestor rather than
   * loading every override upfront; the ancestor list is bounded
   * (depth ≤ 6 soft limit, design §0.1 Q1) so this stays O(depth).
   */
  async findActiveAccountOverride(
    accountIds: readonly string[],
    carrierCatalogId: string,
    serviceCode: string | null,
    at: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<AccountRateOverride | null> {
    if (accountIds.length === 0) return null;
    const client = (tx ?? this.prisma) as AccountTxClient;
    for (const accountId of accountIds) {
      const row = await client.accountRateOverride.findFirst({
        where: {
          accountId,
          ...(activeAt(at, carrierCatalogId, serviceCode) as Prisma.AccountRateOverrideWhereInput),
        },
        orderBy: [{ createdAt: 'desc' }],
        select: { ...OVERRIDE_SELECT, accountId: true },
      });
      if (row !== null) return toAccount(row);
    }
    return null;
  }

  // ---- CRUD --------------------------------------------------------------

  async findById(
    target: RateOverrideTarget,
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<RateOverrideRecord | null> {
    switch (target) {
      case 'USER': {
        const client = (tx ?? this.prisma) as UserTxClient;
        const row = await client.userRateOverride.findUnique({
          where: { id },
          select: { ...OVERRIDE_SELECT, userId: true },
        });
        return row === null ? null : toUser(row);
      }
      case 'GROUP': {
        const client = (tx ?? this.prisma) as GroupTxClient;
        const row = await client.groupRateOverride.findUnique({
          where: { id },
          select: { ...OVERRIDE_SELECT, userGroupId: true },
        });
        return row === null ? null : toGroup(row);
      }
      case 'ACCOUNT': {
        const client = (tx ?? this.prisma) as AccountTxClient;
        const row = await client.accountRateOverride.findUnique({
          where: { id },
          select: { ...OVERRIDE_SELECT, accountId: true },
        });
        return row === null ? null : toAccount(row);
      }
    }
  }

  async listByTarget(
    target: RateOverrideTarget,
    targetId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly RateOverrideRecord[]> {
    switch (target) {
      case 'USER': {
        const client = (tx ?? this.prisma) as UserTxClient;
        const rows = await client.userRateOverride.findMany({
          where: { userId: targetId },
          orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
          select: { ...OVERRIDE_SELECT, userId: true },
        });
        return rows.map(toUser);
      }
      case 'GROUP': {
        const client = (tx ?? this.prisma) as GroupTxClient;
        const rows = await client.groupRateOverride.findMany({
          where: { userGroupId: targetId },
          orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
          select: { ...OVERRIDE_SELECT, userGroupId: true },
        });
        return rows.map(toGroup);
      }
      case 'ACCOUNT': {
        const client = (tx ?? this.prisma) as AccountTxClient;
        const rows = await client.accountRateOverride.findMany({
          where: { accountId: targetId },
          orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
          select: { ...OVERRIDE_SELECT, accountId: true },
        });
        return rows.map(toAccount);
      }
    }
  }

  async create(
    input: CreateOverrideInput,
    tx?: Prisma.TransactionClient,
  ): Promise<RateOverrideRecord> {
    switch (input.target) {
      case 'USER': {
        const client = (tx ?? this.prisma) as UserTxClient;
        const row = await client.userRateOverride.create({
          data: {
            userId: input.userId,
            carrierCatalogId: input.carrierCatalogId,
            serviceCode: input.serviceCode,
            kind: toPrismaKind(input.kind),
            percent: input.percent,
            flatAmount: input.flatAmount,
            flatCurrency: input.flatCurrency,
            tiers: serializeTiers(input.tiers),
            validFrom: input.validFrom,
            validTo: input.validTo,
            active: input.active,
          },
          select: { ...OVERRIDE_SELECT, userId: true },
        });
        return toUser(row);
      }
      case 'GROUP': {
        const client = (tx ?? this.prisma) as GroupTxClient;
        const row = await client.groupRateOverride.create({
          data: {
            userGroupId: input.userGroupId,
            carrierCatalogId: input.carrierCatalogId,
            serviceCode: input.serviceCode,
            kind: toPrismaKind(input.kind),
            percent: input.percent,
            flatAmount: input.flatAmount,
            flatCurrency: input.flatCurrency,
            tiers: serializeTiers(input.tiers),
            validFrom: input.validFrom,
            validTo: input.validTo,
            active: input.active,
          },
          select: { ...OVERRIDE_SELECT, userGroupId: true },
        });
        return toGroup(row);
      }
      case 'ACCOUNT': {
        const client = (tx ?? this.prisma) as AccountTxClient;
        const row = await client.accountRateOverride.create({
          data: {
            accountId: input.accountId,
            carrierCatalogId: input.carrierCatalogId,
            serviceCode: input.serviceCode,
            kind: toPrismaKind(input.kind),
            percent: input.percent,
            flatAmount: input.flatAmount,
            flatCurrency: input.flatCurrency,
            tiers: serializeTiers(input.tiers),
            validFrom: input.validFrom,
            validTo: input.validTo,
            active: input.active,
          },
          select: { ...OVERRIDE_SELECT, accountId: true },
        });
        return toAccount(row);
      }
    }
  }

  async update(
    target: RateOverrideTarget,
    id: string,
    patch: UpdateOverridePatch,
    tx?: Prisma.TransactionClient,
  ): Promise<RateOverrideRecord> {
    const data: Record<string, unknown> = {};
    if (patch.serviceCode !== undefined) data['serviceCode'] = patch.serviceCode;
    if (patch.kind !== undefined) data['kind'] = toPrismaKind(patch.kind);
    if (patch.percent !== undefined) data['percent'] = patch.percent;
    if (patch.flatAmount !== undefined) data['flatAmount'] = patch.flatAmount;
    if (patch.flatCurrency !== undefined)
      data['flatCurrency'] = patch.flatCurrency;
    if (patch.tiers !== undefined) data['tiers'] = serializeTiers(patch.tiers);
    if (patch.validFrom !== undefined) data['validFrom'] = patch.validFrom;
    if (patch.validTo !== undefined) data['validTo'] = patch.validTo;
    if (patch.active !== undefined) data['active'] = patch.active;

    switch (target) {
      case 'USER': {
        const client = (tx ?? this.prisma) as UserTxClient;
        const row = await client.userRateOverride.update({
          where: { id },
          data: data as Prisma.UserRateOverrideUpdateInput,
          select: { ...OVERRIDE_SELECT, userId: true },
        });
        return toUser(row);
      }
      case 'GROUP': {
        const client = (tx ?? this.prisma) as GroupTxClient;
        const row = await client.groupRateOverride.update({
          where: { id },
          data: data as Prisma.GroupRateOverrideUpdateInput,
          select: { ...OVERRIDE_SELECT, userGroupId: true },
        });
        return toGroup(row);
      }
      case 'ACCOUNT': {
        const client = (tx ?? this.prisma) as AccountTxClient;
        const row = await client.accountRateOverride.update({
          where: { id },
          data: data as Prisma.AccountRateOverrideUpdateInput,
          select: { ...OVERRIDE_SELECT, accountId: true },
        });
        return toAccount(row);
      }
    }
  }

  async delete(
    target: RateOverrideTarget,
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    switch (target) {
      case 'USER': {
        const client = (tx ?? this.prisma) as UserTxClient;
        await client.userRateOverride.delete({ where: { id } });
        return;
      }
      case 'GROUP': {
        const client = (tx ?? this.prisma) as GroupTxClient;
        await client.groupRateOverride.delete({ where: { id } });
        return;
      }
      case 'ACCOUNT': {
        const client = (tx ?? this.prisma) as AccountTxClient;
        await client.accountRateOverride.delete({ where: { id } });
        return;
      }
    }
  }
}
