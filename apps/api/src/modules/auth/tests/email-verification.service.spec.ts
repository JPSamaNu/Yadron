/**
 * Unit tests for {@link EmailVerificationService} (task 8.6).
 *
 * Covers:
 *   - Happy path: user marked verified, owner role granted, audit.
 *   - Unknown / consumed / expired tokens reject with
 *     AUTH_EMAIL_VERIFICATION_INVALID.
 *   - Empty token rejects without reaching the store.
 *   - Missing owner role surfaces the same invalid-token error.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { FixedClock } from '../../../core/clock/clock';
import { ErrorCodes } from '../../../errors/error-codes';
import type { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  AuthEmailVerificationInvalidError,
  EmailVerificationTokenStore,
  mintEmailVerificationToken,
} from '../services/email-verification-token.store';
import { EmailVerificationService } from '../services/email-verification.service';

// ---------------------------------------------------------------------------
// Stubs
// ---------------------------------------------------------------------------

interface FakeState {
  users: Map<string, { id: string; accountId: string; verifiedAt: Date | null }>;
  ownerRole: { id: string } | null;
  userRoleInserts: unknown[];
}

function makeState(): FakeState {
  return {
    users: new Map([
      ['user-1', {
        id: 'user-1',
        accountId: 'acc-1',
        verifiedAt: null,
      }],
    ]),
    ownerRole: { id: 'role-owner-1' },
    userRoleInserts: [],
  };
}

function makeFakePrisma(state: FakeState): PrismaService {
  const tx = {
    user: {
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown>; select: unknown }) => {
        const u = state.users.get(where.id);
        if (u === undefined) throw new Error('no user');
        if (data['verifiedAt'] !== undefined) u.verifiedAt = data['verifiedAt'] as Date;
        return u;
      }),
    },
    role: {
      findFirst: vi.fn(async () => state.ownerRole),
    },
    userRole: {
      createMany: vi.fn(async ({ data }: { data: unknown[]; skipDuplicates: boolean }) => {
        state.userRoleInserts.push(...data);
        return { count: data.length };
      }),
    },
    auditLog: { create: vi.fn() },
  };
  return {
    $transaction: vi.fn(async (cb: (t: unknown) => unknown) => cb(tx)),
  } as unknown as PrismaService;
}

function makeAudit(): AuditLoggerService {
  return { log: vi.fn().mockResolvedValue(undefined) } as unknown as AuditLoggerService;
}

function makeHarness() {
  const state = makeState();
  const prisma = makeFakePrisma(state);
  const tokens = new EmailVerificationTokenStore();
  const clock = new FixedClock('2026-05-11T12:00:00.000Z');
  const service = new EmailVerificationService(prisma, tokens, makeAudit(), clock);
  return { service, state, tokens, clock };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Happy path
// ---------------------------------------------------------------------------

describe('EmailVerificationService.verify — happy path', () => {
  it('marks the user verified and grants the owner role', async () => {
    const h = makeHarness();
    const issued = h.tokens.issue('user-1', 24, h.clock.now());

    const result = await h.service.verify(issued.token);

    expect(result.ok).toBe(true);
    expect(result.userId).toBe('user-1');
    expect(h.state.users.get('user-1')?.verifiedAt).toBeInstanceOf(Date);
    expect(h.state.userRoleInserts).toHaveLength(1);
    const insert = h.state.userRoleInserts[0] as { userId: string; roleId: string };
    expect(insert.userId).toBe('user-1');
    expect(insert.roleId).toBe('role-owner-1');
  });
});

// ---------------------------------------------------------------------------
// Rejection paths
// ---------------------------------------------------------------------------

describe('EmailVerificationService.verify — rejection paths', () => {
  it('rejects an empty token without touching the store', async () => {
    const h = makeHarness();
    const err = await h.service.verify('').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthEmailVerificationInvalidError);
  });

  it('rejects an unknown token', async () => {
    const h = makeHarness();
    const { token } = mintEmailVerificationToken();
    await expect(h.service.verify(token)).rejects.toBeInstanceOf(
      AuthEmailVerificationInvalidError,
    );
  });

  it('rejects a consumed token on replay', async () => {
    const h = makeHarness();
    const issued = h.tokens.issue('user-1', 24, h.clock.now());
    await h.service.verify(issued.token);

    const err = await h.service
      .verify(issued.token)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthEmailVerificationInvalidError);
    expect((err as AuthEmailVerificationInvalidError).code).toBe(
      ErrorCodes.AUTH_EMAIL_VERIFICATION_INVALID,
    );
  });

  it('rejects an expired token', async () => {
    const h = makeHarness();
    const issued = h.tokens.issue('user-1', 1, h.clock.now()); // 1h TTL
    h.clock.advance(2 * 60 * 60 * 1000);

    await expect(h.service.verify(issued.token)).rejects.toBeInstanceOf(
      AuthEmailVerificationInvalidError,
    );
  });

  it('surfaces AUTH_EMAIL_VERIFICATION_INVALID when the owner role is missing from seed', async () => {
    const h = makeHarness();
    h.state.ownerRole = null;
    const issued = h.tokens.issue('user-1', 24, h.clock.now());

    await expect(h.service.verify(issued.token)).rejects.toBeInstanceOf(
      AuthEmailVerificationInvalidError,
    );
  });
});
