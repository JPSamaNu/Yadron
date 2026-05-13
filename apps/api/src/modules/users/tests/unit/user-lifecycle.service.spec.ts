/**
 * Unit tests for {@link UserLifecycleService} (task 16.2).
 *
 * Requirement refs:
 *   - 4.3 — disable sets `disabledAt` + bumps `permVersion` +
 *     revokes refresh tokens + writes audit.
 *   - 4.4 — enable clears `disabledAt` + bumps `permVersion` +
 *     revokes stale refresh tokens + writes audit.
 *   - 5.6 — every permission-affecting change increments
 *     `permVersion`; the test asserts the increment on both sides.
 *
 * We drive in-memory fakes for the repository and refresh-token
 * service rather than booting Postgres. Mocking is limited to the
 * seams the service talks to (`PrismaService.$transaction` is a
 * pass-through; audit is a spy).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuditLoggerService } from '../../../../audit/audit-logger.service';
import { FixedClock } from '../../../../core/clock/clock';
import type { PrismaService } from '../../../../infra/prisma/prisma.service';
import type { RefreshTokenService } from '../../../auth/services/refresh-token.service';

import {
  UserAlreadyDisabledError,
  UserAlreadyEnabledError,
  UserNotFoundError,
} from '../../domain/errors';
import type { UsersModuleUserRepository } from '../../repositories/user.repository';
import { UserLifecycleService } from '../../services/user-lifecycle.service';

// ---------------------------------------------------------------------------
// In-memory fake user repo
// ---------------------------------------------------------------------------

interface FakeUserRow {
  id: string;
  accountId: string;
  tenantRootId: string;
  email: string;
  displayName: string;
  disabledAt: Date | null;
  permVersion: number;
}

class FakeUserRepo {
  readonly rows = new Map<string, FakeUserRow>();

  seed(row: FakeUserRow): void {
    this.rows.set(row.id, { ...row });
  }

  async findLifecycleById(id: string): Promise<FakeUserRow | null> {
    const row = this.rows.get(id);
    return row === undefined ? null : { ...row };
  }

  async disable(id: string, now: Date): Promise<{ permVersion: number }> {
    const row = this.rows.get(id);
    if (row === undefined) throw new Error(`missing ${id}`);
    row.disabledAt = now;
    row.permVersion += 1;
    return { permVersion: row.permVersion };
  }

  async enable(id: string): Promise<{ permVersion: number }> {
    const row = this.rows.get(id);
    if (row === undefined) throw new Error(`missing ${id}`);
    row.disabledAt = null;
    row.permVersion += 1;
    return { permVersion: row.permVersion };
  }
}

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

const ACCOUNT = '11111111-1111-1111-1111-111111111111';
const TENANT = '11111111-1111-1111-1111-111111111111';
const USER = '22222222-2222-2222-2222-222222222222';
const ADMIN = '33333333-3333-3333-3333-333333333333';

interface Fixture {
  service: UserLifecycleService;
  repo: FakeUserRepo;
  refresh: { revokeAllForUser: ReturnType<typeof vi.fn> };
  audit: { log: ReturnType<typeof vi.fn> };
  clock: FixedClock;
}

function makeFixture(): Fixture {
  const repo = new FakeUserRepo();
  repo.seed({
    id: USER,
    accountId: ACCOUNT,
    tenantRootId: TENANT,
    email: 'sub@example.mx',
    displayName: 'Sub User',
    disabledAt: null,
    permVersion: 7,
  });

  const prisma = {
    $transaction: vi.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => fn({} as unknown),
    ),
  } as unknown as PrismaService;

  const refresh = { revokeAllForUser: vi.fn().mockResolvedValue(2) };
  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  const clock = new FixedClock('2026-05-13T12:00:00Z');

  const service = new UserLifecycleService(
    prisma,
    repo as unknown as UsersModuleUserRepository,
    refresh as unknown as RefreshTokenService,
    audit as unknown as AuditLoggerService,
    clock,
  );

  return { service, repo, refresh, audit, clock };
}

const ACTOR = {
  userId: ADMIN,
  accountId: ACCOUNT,
  tenantRootId: TENANT,
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('UserLifecycleService.disable', () => {
  let fx: Fixture;
  beforeEach(() => {
    fx = makeFixture();
  });

  it('sets disabledAt, bumps permVersion, revokes refresh tokens, writes audit', async () => {
    const result = await fx.service.disable({
      userId: USER,
      actor: ACTOR,
      reason: 'fraud investigation',
    });

    expect(result).toEqual({
      userId: USER,
      disabledAt: new Date('2026-05-13T12:00:00Z'),
      permVersion: 8,
      revokedRefreshTokenCount: 2,
    });

    expect(fx.refresh.revokeAllForUser).toHaveBeenCalledTimes(1);
    expect(fx.refresh.revokeAllForUser.mock.calls[0]?.[0]).toBe(USER);

    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as {
      action: string;
      actorUserId?: string;
      after?: { permVersion: number; revokedRefreshTokenCount: number };
    };
    expect(audited.action).toBe('user.disabled');
    expect(audited.actorUserId).toBe(ADMIN);
    expect(audited.after?.permVersion).toBe(8);
    expect(audited.after?.revokedRefreshTokenCount).toBe(2);
  });

  it('rejects a disable on an already-disabled user', async () => {
    fx.repo.seed({
      id: USER,
      accountId: ACCOUNT,
      tenantRootId: TENANT,
      email: 'sub@example.mx',
      displayName: 'Sub',
      disabledAt: new Date('2026-05-01T00:00:00Z'),
      permVersion: 9,
    });

    await expect(
      fx.service.disable({ userId: USER, actor: ACTOR }),
    ).rejects.toBeInstanceOf(UserAlreadyDisabledError);
    expect(fx.refresh.revokeAllForUser).not.toHaveBeenCalled();
    expect(fx.audit.log).not.toHaveBeenCalled();
  });

  it('rejects when the user does not exist', async () => {
    await expect(
      fx.service.disable({
        userId: '00000000-0000-0000-0000-000000000000',
        actor: ACTOR,
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});

describe('UserLifecycleService.enable', () => {
  let fx: Fixture;
  beforeEach(() => {
    fx = makeFixture();
    // Start from a disabled user so enable has something to do.
    fx.repo.seed({
      id: USER,
      accountId: ACCOUNT,
      tenantRootId: TENANT,
      email: 'sub@example.mx',
      displayName: 'Sub User',
      disabledAt: new Date('2026-05-01T00:00:00Z'),
      permVersion: 11,
    });
  });

  it('clears disabledAt, bumps permVersion, revokes stale refresh tokens, writes audit', async () => {
    const result = await fx.service.enable({
      userId: USER,
      actor: ACTOR,
      reason: 'reinstated',
    });

    expect(result.disabledAt).toBeNull();
    expect(result.permVersion).toBe(12);
    expect(result.revokedRefreshTokenCount).toBe(2);

    expect(fx.refresh.revokeAllForUser).toHaveBeenCalledTimes(1);
    expect(fx.refresh.revokeAllForUser.mock.calls[0]?.[0]).toBe(USER);

    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as {
      action: string;
      after?: { permVersion: number; disabledAt: null };
    };
    expect(audited.action).toBe('user.enabled');
    expect(audited.after?.permVersion).toBe(12);
    expect(audited.after?.disabledAt).toBeNull();
  });

  it('rejects an enable on an already-enabled user', async () => {
    fx.repo.seed({
      id: USER,
      accountId: ACCOUNT,
      tenantRootId: TENANT,
      email: 'sub@example.mx',
      displayName: 'Sub',
      disabledAt: null,
      permVersion: 9,
    });

    await expect(
      fx.service.enable({ userId: USER, actor: ACTOR }),
    ).rejects.toBeInstanceOf(UserAlreadyEnabledError);
    expect(fx.refresh.revokeAllForUser).not.toHaveBeenCalled();
    expect(fx.audit.log).not.toHaveBeenCalled();
  });

  it('rejects when the user does not exist', async () => {
    await expect(
      fx.service.enable({
        userId: '00000000-0000-0000-0000-000000000000',
        actor: ACTOR,
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
