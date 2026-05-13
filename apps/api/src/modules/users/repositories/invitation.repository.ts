/**
 * `InvitationRepository` — data access for the `invitation` table
 * (task 16.1).
 *
 * Design refs: §3.2 (Users module owns the invitation lifecycle),
 * §1.8 (services own policy, repositories own queries).
 *
 * Requirement refs:
 *   - 4.1 — `create` inserts a pending invitation; `findByTokenHash`
 *     is what the accept endpoint uses to resolve a presented token.
 *   - 4.2 — `markAccepted` marks the row consumed atomically with
 *     the user-creation INSERT (the service wraps both in a single
 *     Prisma transaction).
 *
 * Hashing choice matches the refresh-token and email-verification
 * patterns: the raw 256-bit token only ever exists in flight
 * (embedded in the invitation email URL); the DB only stores the
 * SHA-256 hex digest. A slow KDF would add no security against the
 * 2^256 preimage space and would stall the accept endpoint.
 */

import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Invitation as PrismaInvitation, Prisma } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type { Invitation } from '../domain/user-types';

type TxClient = Pick<Prisma.TransactionClient, 'invitation'>;

/** Prisma select projection matching {@link Invitation}. */
const INVITATION_SELECT = {
  id: true,
  accountId: true,
  tenantRootId: true,
  email: true,
  tokenHash: true,
  rolesToGrant: true,
  expiresAt: true,
  acceptedAt: true,
  revokedAt: true,
  createdByUserId: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.InvitationSelect;

function toInvitation(
  row: Pick<PrismaInvitation, keyof typeof INVITATION_SELECT>,
): Invitation {
  return {
    id: row.id,
    accountId: row.accountId,
    tenantRootId: row.tenantRootId,
    email: row.email,
    tokenHash: row.tokenHash,
    rolesToGrant: row.rolesToGrant,
    expiresAt: row.expiresAt,
    acceptedAt: row.acceptedAt,
    revokedAt: row.revokedAt,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Generate a fresh 256-bit random token (base64url) and its SHA-256
 * hex hash. Exposed as a named export so tests can exercise it
 * without instantiating the repository.
 */
export function mintInvitationToken(): {
  token: string;
  tokenHash: string;
} {
  const raw = randomBytes(32).toString('base64url');
  return { token: raw, tokenHash: hashInvitationToken(raw) };
}

/** Hash a presented invitation token with SHA-256 hex for lookup. */
export function hashInvitationToken(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

@Injectable()
export class InvitationRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Insert a fresh pending invitation. When `tx` is supplied the
   * INSERT participates in the caller's transaction (the service
   * writes the audit row in the same tx).
   */
  async create(
    input: {
      accountId: string;
      tenantRootId: string;
      email: string;
      tokenHash: string;
      rolesToGrant: readonly string[];
      expiresAt: Date;
      createdByUserId: string | null;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<Invitation> {
    const client = (tx ?? this.prisma) as TxClient;
    const data: Prisma.InvitationCreateInput = {
      email: input.email.trim().toLowerCase(),
      tokenHash: input.tokenHash,
      rolesToGrant: [...input.rolesToGrant],
      expiresAt: input.expiresAt,
      tenantRootId: input.tenantRootId,
      account: { connect: { id: input.accountId } },
    };
    if (input.createdByUserId !== null) {
      data.createdBy = { connect: { id: input.createdByUserId } };
    }
    const row = await client.invitation.create({
      data,
      select: INVITATION_SELECT,
    });
    return toInvitation(row);
  }

  /**
   * Look up an invitation by id. Tenant filtering is the caller's
   * responsibility (service layer applies the principal's
   * `DataScope` via `TenantScope`).
   */
  async findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Invitation | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.invitation.findUnique({
      where: { id },
      select: INVITATION_SELECT,
    });
    return row === null ? null : toInvitation(row);
  }

  /**
   * Look up an invitation by its SHA-256 token hash. `null` when no
   * such row exists — the service maps every negative outcome
   * (unknown / expired / accepted / revoked) to the same
   * enumeration-resistant response shape.
   */
  async findByTokenHash(
    tokenHash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Invitation | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.invitation.findUnique({
      where: { tokenHash },
      select: INVITATION_SELECT,
    });
    return row === null ? null : toInvitation(row);
  }

  /**
   * List pending invitations (not accepted, not revoked, not yet
   * expired at `now`) for an account. Used by the admin UI to show
   * the "outstanding invitations" list.
   */
  async listPendingForAccount(
    accountId: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly Invitation[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.invitation.findMany({
      where: {
        accountId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      select: INVITATION_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toInvitation);
  }

  /**
   * Mark the invitation accepted. Typically invoked inside the same
   * Prisma transaction as the `User.create` that accept triggers,
   * so a mid-flight crash rolls both sides back.
   */
  async markAccepted(
    id: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.invitation.update({
      where: { id },
      data: { acceptedAt: now },
    });
  }

  /**
   * Rotate the token on an outstanding invitation. Used by `resend`
   * so a user whose original email landed in spam can click a new
   * link without the admin revoking + reissuing from scratch. The
   * old hash is overwritten atomically.
   */
  async rotateToken(
    id: string,
    input: { tokenHash: string; expiresAt: Date },
    tx?: Prisma.TransactionClient,
  ): Promise<Invitation> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.invitation.update({
      where: { id },
      data: {
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      },
      select: INVITATION_SELECT,
    });
    return toInvitation(row);
  }

  /**
   * Mark the invitation revoked. Revoked + expired invitations
   * surface the same `INVITATION_EXPIRED` error on accept (single
   * error shape resists probing).
   */
  async markRevoked(
    id: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.invitation.update({
      where: { id },
      data: { revokedAt: now },
    });
  }
}
