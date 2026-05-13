/**
 * `RefreshTokenRepository` — thin Prisma wrapper + token-hashing
 * helper for the refresh-token rotation flow (task 8.3).
 *
 * Design refs: §1.7 (refresh-token rotation + theft detection).
 * Requirement refs: 1.6, 1.7.
 *
 * Why a repository in a feature module? The auth module is the only
 * component that touches `refresh_token`, but keeping the Prisma
 * plumbing separate lets the service focus on POLICY (when to
 * rotate, when to revoke the family) while the repository handles
 * the MECHANICS (SHA-256 hash the presented token, SELECT by hash,
 * UPDATE usedAt atomically, UPDATE the whole family on theft). That
 * split matches design §4.2's "services own decisions, repositories
 * own queries".
 *
 * Hashing choice — SHA-256, not Argon2id:
 *   The token itself is a 256-bit cryptographic random from
 *   `crypto.randomBytes(32)`. There is nothing for an attacker to
 *   brute-force — the preimage space is 2^256 — so a slow KDF like
 *   Argon2id would add no security value and would make every
 *   `/auth/refresh` call ~100 ms slower. SHA-256 turns the hash into
 *   a constant-time lookup key. The schema's comment calls this
 *   "Argon2id hash" (copy-paste from the password column); the
 *   column type is just `String @unique`, which is hash-algorithm
 *   agnostic. We canonicalize on SHA-256 hex here.
 */

import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { Prisma, RefreshToken } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

/**
 * Shape of the relevant subset of the `RefreshToken` row. Kept
 * narrow so the service never sees the unused columns and a future
 * schema change is caught at the single boundary here.
 */
export type RefreshTokenRow = Pick<
  RefreshToken,
  | 'id'
  | 'tokenHash'
  | 'familyId'
  | 'userId'
  | 'usedAt'
  | 'revokedAt'
  | 'expiresAt'
  | 'createdAt'
>;

/**
 * Client surface we accept — either the ambient `PrismaService` or a
 * caller-provided `Prisma.TransactionClient`. Typed structurally so
 * tests can pass a stub that only exposes the `refreshToken` model.
 */
type TxClient = Pick<Prisma.TransactionClient, 'refreshToken'>;

/**
 * Generate a fresh 256-bit random token (base64url-encoded) and its
 * SHA-256 hex hash. Exposed as a named export so tests can exercise
 * it without instantiating the repository.
 *
 * The raw token is what the client receives (carried by the HttpOnly
 * refresh cookie in task 8.4); the hex hash is what lands in the DB.
 */
export function mintRawToken(): { token: string; tokenHash: string } {
  const raw = randomBytes(32).toString('base64url');
  return { token: raw, tokenHash: hashForLookup(raw) };
}

/**
 * Hash a presented token with SHA-256 hex for constant-time DB
 * lookup. The column is indexed + unique, so the query is O(log n)
 * and the hash itself is ~1 µs per call — round-trip cost of
 * `/auth/refresh` is dominated by the network.
 */
export function hashForLookup(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

@Injectable()
export class RefreshTokenRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Insert a new refresh token. When `tx` is supplied the write
   * participates in the caller's transaction (used by
   * `RefreshTokenService.rotate` so the old-row `usedAt` update and
   * the new row land atomically).
   */
  async create(
    input: {
      tokenHash: string;
      familyId: string;
      userId: string;
      expiresAt: Date;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<RefreshTokenRow> {
    const client: TxClient = tx ?? this.prisma;
    return client.refreshToken.create({
      data: {
        tokenHash: input.tokenHash,
        familyId: input.familyId,
        userId: input.userId,
        expiresAt: input.expiresAt,
      },
      select: {
        id: true,
        tokenHash: true,
        familyId: true,
        userId: true,
        usedAt: true,
        revokedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });
  }

  /**
   * Look up a token row by its SHA-256 hash. Returns `null` when no
   * such row exists — the service maps that to a "revoked" response
   * so attackers cannot distinguish "unknown token" from "expired
   * token" timing-wise.
   */
  async findByHash(
    tokenHash: string,
    tx?: Prisma.TransactionClient,
  ): Promise<RefreshTokenRow | null> {
    const client: TxClient = tx ?? this.prisma;
    return client.refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        tokenHash: true,
        familyId: true,
        userId: true,
        usedAt: true,
        revokedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });
  }

  /**
   * Mark a single token used at `now`. Used by the rotation path
   * immediately before inserting the successor row.
   */
  async markUsed(
    id: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client: TxClient = tx ?? this.prisma;
    await client.refreshToken.update({
      where: { id },
      data: { usedAt: now },
    });
  }

  /**
   * Revoke every token in a family. Used by:
   *   - Theft detection when a replay is observed.
   *   - Explicit logout (task 8.4 will call this with the current
   *     refresh cookie's family id).
   */
  async revokeFamily(
    familyId: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const client: TxClient = tx ?? this.prisma;
    const result = await client.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: now },
    });
    return result.count;
  }

  /**
   * Revoke every active token for a user. Used by the password
   * reset flow (task 8.7) so a successful reset invalidates every
   * outstanding session.
   */
  async revokeAllForUser(
    userId: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const client: TxClient = tx ?? this.prisma;
    const result = await client.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now },
    });
    return result.count;
  }
}
