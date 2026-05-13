/**
 * Unit tests for {@link RefreshTokenService} (task 8.3).
 *
 * Covers the rotation + theft-detection contract per design §1.7 and
 * requirements 1.4 / 1.6 / 1.7:
 *   - `issue` mints a fresh token + family.
 *   - `rotate` marks the presented token used and emits a successor
 *     in the same family.
 *   - Replay of an already-used token revokes the whole family and
 *     throws `AuthRefreshTheftDetectedError`.
 *   - Expired / revoked / unknown tokens uniformly surface as
 *     `AuthRefreshRevokedError` (so attackers can't time-probe).
 *   - `revokeAllForUser` bulk-updates.
 *
 * We stub PrismaService end-to-end: `$transaction(cb)` passes a fake
 * `tx` client that holds an in-memory row map keyed by `tokenHash`.
 * That lets the tests exercise the real rotation logic without
 * booting a PG container.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FixedClock } from '../../../core/clock/clock';
import { ErrorCodes } from '../../../errors/error-codes';
import { ConfigService } from '../../../infra/config/config.service';
import { loadEnv } from '../../../infra/config/env';
import type { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  RefreshTokenRepository,
  hashForLookup,
} from '../repositories/refresh-token.repository';
import {
  AuthRefreshRevokedError,
  AuthRefreshTheftDetectedError,
  RefreshTokenService,
} from '../services/refresh-token.service';

// ---------------------------------------------------------------------------
// In-memory Prisma stub
// ---------------------------------------------------------------------------

interface FakeRow {
  id: string;
  tokenHash: string;
  familyId: string;
  userId: string;
  usedAt: Date | null;
  revokedAt: Date | null;
  expiresAt: Date;
  createdAt: Date;
}

interface FakeStore {
  rows: Map<string, FakeRow>;
  autoIncrement: number;
}

function makeStore(): FakeStore {
  return { rows: new Map(), autoIncrement: 1 };
}

function makeTxClient(store: FakeStore): {
  refreshToken: {
    create: (args: { data: Record<string, unknown>; select?: unknown }) => Promise<FakeRow>;
    findUnique: (args: {
      where: { tokenHash: string };
    }) => Promise<FakeRow | null>;
    update: (args: {
      where: { id: string };
      data: Record<string, unknown>;
    }) => Promise<FakeRow>;
    updateMany: (args: {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    }) => Promise<{ count: number }>;
  };
} {
  return {
    refreshToken: {
      create: vi.fn(async ({ data }) => {
        const row: FakeRow = {
          id: `row-${store.autoIncrement++}`,
          tokenHash: data['tokenHash'] as string,
          familyId: data['familyId'] as string,
          userId: data['userId'] as string,
          usedAt: null,
          revokedAt: null,
          expiresAt: data['expiresAt'] as Date,
          createdAt: new Date(),
        };
        store.rows.set(row.tokenHash, row);
        return row;
      }),
      findUnique: vi.fn(async ({ where }) => {
        return store.rows.get(where.tokenHash) ?? null;
      }),
      update: vi.fn(async ({ where, data }) => {
        for (const row of store.rows.values()) {
          if (row.id === where.id) {
            if (data['usedAt'] !== undefined) row.usedAt = data['usedAt'] as Date;
            if (data['revokedAt'] !== undefined) row.revokedAt = data['revokedAt'] as Date;
            return row;
          }
        }
        throw new Error(`no row with id=${where.id}`);
      }),
      updateMany: vi.fn(async ({ where, data }) => {
        let count = 0;
        const familyId = (where as { familyId?: string }).familyId;
        const userId = (where as { userId?: string }).userId;
        const revokedAtFilter = (where as { revokedAt?: unknown }).revokedAt;
        for (const row of store.rows.values()) {
          const familyMatch =
            familyId === undefined || row.familyId === familyId;
          const userMatch = userId === undefined || row.userId === userId;
          const revokedMatch =
            revokedAtFilter === null ? row.revokedAt === null : true;
          if (familyMatch && userMatch && revokedMatch) {
            if (data['revokedAt'] !== undefined) {
              row.revokedAt = data['revokedAt'] as Date;
              count += 1;
            }
          }
        }
        return { count };
      }),
    },
  };
}

function makePrisma(store: FakeStore): PrismaService {
  const tx = makeTxClient(store);
  return {
    $transaction: vi.fn(async (cb: (t: unknown) => unknown) => cb(tx)),
    refreshToken: tx.refreshToken,
  } as unknown as PrismaService;
}

// ---------------------------------------------------------------------------
// Test setup
// ---------------------------------------------------------------------------

function makeService(overrides: {
  store?: FakeStore;
  clock?: FixedClock;
  config?: ConfigService;
} = {}): {
  service: RefreshTokenService;
  store: FakeStore;
  clock: FixedClock;
  prisma: PrismaService;
} {
  const store = overrides.store ?? makeStore();
  const clock = overrides.clock ?? new FixedClock('2026-05-11T12:00:00.000Z');
  const config =
    overrides.config ??
    new ConfigService(
      loadEnv({ NODE_ENV: 'test', AUTH_REFRESH_TTL_DAYS: '30' }),
    );
  const prisma = makePrisma(store);
  const repo = new RefreshTokenRepository(prisma);
  const service = new RefreshTokenService(prisma, config, repo, clock);
  return { service, store, clock, prisma };
}

const userId = '00000000-0000-0000-0000-000000000aaa';

// ---------------------------------------------------------------------------
// issue
// ---------------------------------------------------------------------------

describe('RefreshTokenService.issue', () => {
  it('creates a new row with a fresh family id and 30-day expiry', async () => {
    const clock = new FixedClock('2026-05-11T12:00:00.000Z');
    const { service, store } = makeService({ clock });

    const issued = await service.issue({ userId });

    expect(issued.token.length).toBeGreaterThan(20);
    expect(issued.familyId).toMatch(/^[0-9a-f-]{36}$/);
    expect(store.rows.size).toBe(1);
    const row = [...store.rows.values()][0] as FakeRow;
    expect(row.userId).toBe(userId);
    expect(row.familyId).toBe(issued.familyId);
    expect(row.usedAt).toBeNull();
    expect(row.revokedAt).toBeNull();
    expect(row.expiresAt.getTime() - clock.now().getTime()).toBe(
      30 * 24 * 60 * 60 * 1000,
    );
  });

  it('reuses an existing family id when provided', async () => {
    const { service, store } = makeService();
    const existingFamilyId = '11111111-1111-1111-1111-111111111111';

    const issued = await service.issue({ userId, familyId: existingFamilyId });

    expect(issued.familyId).toBe(existingFamilyId);
    const row = [...store.rows.values()][0] as FakeRow;
    expect(row.familyId).toBe(existingFamilyId);
  });
});

// ---------------------------------------------------------------------------
// rotate — happy path
// ---------------------------------------------------------------------------

describe('RefreshTokenService.rotate — happy path', () => {
  it('marks presented token used and emits a successor in the same family', async () => {
    const { service, store } = makeService();
    const issued = await service.issue({ userId });

    const rotated = await service.rotate(issued.token);

    expect(rotated.familyId).toBe(issued.familyId);
    expect(rotated.token).not.toBe(issued.token);

    // Old row: usedAt set, revokedAt still null.
    const oldRow = store.rows.get(hashForLookup(issued.token));
    expect(oldRow?.usedAt).toBeInstanceOf(Date);
    expect(oldRow?.revokedAt).toBeNull();

    // New row: same family, fresh hash.
    const newRow = store.rows.get(hashForLookup(rotated.token));
    expect(newRow?.familyId).toBe(issued.familyId);
    expect(newRow?.usedAt).toBeNull();
  });

  it('rotation chain preserves the same family across multiple rotations', async () => {
    const { service } = makeService();
    const first = await service.issue({ userId });
    const second = await service.rotate(first.token);
    const third = await service.rotate(second.token);

    expect(second.familyId).toBe(first.familyId);
    expect(third.familyId).toBe(first.familyId);
  });
});

// ---------------------------------------------------------------------------
// rotate — theft detection
// ---------------------------------------------------------------------------

describe('RefreshTokenService.rotate — theft detection', () => {
  it('replay of a used token throws AuthRefreshTheftDetectedError and revokes the whole family', async () => {
    const { service, store } = makeService();
    const first = await service.issue({ userId });
    const second = await service.rotate(first.token);
    // Also issue a third sibling on the same family via rotate.
    const third = await service.rotate(second.token);

    // Replay the first (already-rotated) token.
    const err = await service
      .rotate(first.token)
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthRefreshTheftDetectedError);
    expect((err as AuthRefreshTheftDetectedError).code).toBe(
      ErrorCodes.AUTH_REFRESH_THEFT_DETECTED,
    );

    // Every row in the family — even ones that haven't been used —
    // must now be revoked.
    for (const row of store.rows.values()) {
      if (row.familyId === first.familyId) {
        expect(row.revokedAt).toBeInstanceOf(Date);
      }
    }
    // The newest (3rd) rotated token is also unusable now.
    const replayOnThird = await service
      .rotate(third.token)
      .catch((e: unknown) => e);
    expect(replayOnThird).toBeInstanceOf(AuthRefreshRevokedError);
  });
});

// ---------------------------------------------------------------------------
// rotate — rejection modes
// ---------------------------------------------------------------------------

describe('RefreshTokenService.rotate — rejects bad input', () => {
  it('rejects an empty presented token', async () => {
    const { service } = makeService();
    await expect(service.rotate('')).rejects.toBeInstanceOf(
      AuthRefreshRevokedError,
    );
  });

  it('rejects an unknown token hash', async () => {
    const { service } = makeService();
    await expect(
      service.rotate('this-is-not-a-known-token'),
    ).rejects.toBeInstanceOf(AuthRefreshRevokedError);
  });

  it('rejects an expired token with AuthRefreshRevokedError', async () => {
    const clock = new FixedClock('2026-05-11T12:00:00.000Z');
    const { service } = makeService({ clock });
    const issued = await service.issue({ userId });

    // Advance the clock past the 30-day expiry.
    clock.advance(31 * 24 * 60 * 60 * 1000);

    await expect(service.rotate(issued.token)).rejects.toBeInstanceOf(
      AuthRefreshRevokedError,
    );
  });

  it('rejects an explicitly revoked token with AuthRefreshRevokedError', async () => {
    const { service } = makeService();
    const issued = await service.issue({ userId });
    await service.revokeFamily(issued.familyId);

    await expect(service.rotate(issued.token)).rejects.toBeInstanceOf(
      AuthRefreshRevokedError,
    );
  });
});

// ---------------------------------------------------------------------------
// revokeAllForUser
// ---------------------------------------------------------------------------

describe('RefreshTokenService.revokeAllForUser', () => {
  it('bulk-revokes every active token for a user across families', async () => {
    const { service, store } = makeService();
    const a = await service.issue({ userId });
    const b = await service.issue({ userId });
    const otherUser = '00000000-0000-0000-0000-00000000bbbb';
    const c = await service.issue({ userId: otherUser });

    const count = await service.revokeAllForUser(userId);

    expect(count).toBe(2);
    expect(store.rows.get(hashForLookup(a.token))?.revokedAt).toBeInstanceOf(
      Date,
    );
    expect(store.rows.get(hashForLookup(b.token))?.revokedAt).toBeInstanceOf(
      Date,
    );
    expect(store.rows.get(hashForLookup(c.token))?.revokedAt).toBeNull();
  });
});
