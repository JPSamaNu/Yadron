/**
 * Unit tests for {@link PasswordResetService} (task 8.7).
 *
 * PrismaService is stubbed with an in-memory transaction client so
 * we can observe the `user.update` call (passwordHash + permVersion
 * bump) without a live DB. MailerService, RefreshTokenService, and
 * AuditLoggerService are mocked so the suite stays fast.
 *
 * Covers:
 *   - requestReset happy path: mail sent + audit logged.
 *   - requestReset is a silent no-op on an unregistered email
 *     (enumeration resistance).
 *   - requestReset reuses the active token within 60 s and skips
 *     the mailer.
 *   - confirmReset happy path: password replaced, permVersion
 *     bumped, every refresh token revoked, audit logged.
 *   - confirmReset rejects an unknown / expired / consumed token.
 *   - confirmReset rejects an empty token up-front.
 *   - DTO layer rejects a short password (validation spec already
 *     covers this; the service smoke-check asserts the happy path
 *     accepts 8-char passwords).
 */

import * as argon2 from 'argon2';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { FixedClock } from '../../../core/clock/clock';
import { ErrorCodes } from '../../../errors/error-codes';
import { ConfigService } from '../../../infra/config/config.service';
import { loadEnv } from '../../../infra/config/env';
import { MailerService } from '../../../infra/mailer/mailer.service';
import type { PrismaService } from '../../../infra/prisma/prisma.service';
import { PasswordHasherService } from '../services/password-hasher.service';
import {
  AuthPasswordResetInvalidError,
  PasswordResetTokenStore,
} from '../services/password-reset-token.store';
import { PasswordResetService } from '../services/password-reset.service';
import type { RefreshTokenService } from '../services/refresh-token.service';

// ---------------------------------------------------------------------------
// Stubs
// ---------------------------------------------------------------------------

interface FakeUserRow {
  id: string;
  accountId: string;
  email: string;
  displayName: string;
  passwordHash: string;
  permVersion: number;
  verifiedAt: Date | null;
}

interface FakeState {
  users: Map<string, FakeUserRow>;
  userUpdates: Array<{ where: { id: string }; data: Record<string, unknown> }>;
}

function makeState(initial?: Partial<FakeUserRow>): FakeState {
  const user: FakeUserRow = {
    id: 'user-1',
    accountId: 'acc-1',
    email: 'owner@example.mx',
    displayName: 'Owner',
    passwordHash: '$argon2id$v=19$m=65536,t=3,p=1$aaaa$bbbb',
    permVersion: 5,
    verifiedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...initial,
  };
  const users = new Map<string, FakeUserRow>();
  users.set(user.id, user);
  return { users, userUpdates: [] };
}

function makeFakePrisma(state: FakeState): PrismaService {
  const txFactory = () => ({
    user: {
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
          select: unknown;
        }) => {
          const u = state.users.get(where.id);
          if (u === undefined) throw new Error('no user');
          if (typeof data['passwordHash'] === 'string') {
            u.passwordHash = data['passwordHash'] as string;
          }
          const perm = data['permVersion'] as { increment?: number } | undefined;
          if (perm !== undefined && typeof perm.increment === 'number') {
            u.permVersion = u.permVersion + perm.increment;
          }
          state.userUpdates.push({ where, data });
          return { id: u.id, accountId: u.accountId };
        },
      ),
      findFirst: vi.fn(async ({ where }: { where: { email: string } }) => {
        for (const u of state.users.values()) {
          if (u.email === where.email) return u;
        }
        return null;
      }),
    },
    auditLog: { create: vi.fn() },
  });

  // Outer client used for non-transactional lookups (`requestReset`).
  const outer = txFactory();
  return {
    user: outer.user,
    $transaction: vi.fn(async (cb: (t: unknown) => unknown) => cb(txFactory())),
  } as unknown as PrismaService;
}

function makeConfig(): ConfigService {
  return new ConfigService(loadEnv({ NODE_ENV: 'test' }));
}

function makeFastHasher(): PasswordHasherService {
  return new PasswordHasherService({
    authArgonMemoryKib: argon2.limits.memoryCost.min,
    authArgonTimeCost: 2,
    authArgonParallelism: 1,
  } as unknown as ConfigService);
}

function makeMailer(
  send: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({ messageId: null }),
): MailerService {
  return { send } as unknown as MailerService;
}

function makeRefreshTokenService(
  revoke: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue(3),
): RefreshTokenService {
  return { revokeAllForUser: revoke } as unknown as RefreshTokenService;
}

function makeAudit(): AuditLoggerService {
  return { log: vi.fn().mockResolvedValue(undefined) } as unknown as AuditLoggerService;
}

interface Harness {
  service: PasswordResetService;
  state: FakeState;
  mailerSend: ReturnType<typeof vi.fn>;
  audit: AuditLoggerService;
  clock: FixedClock;
  tokens: PasswordResetTokenStore;
  revokeAllForUser: ReturnType<typeof vi.fn>;
}

function makeHarness(initialUser?: Partial<FakeUserRow>): Harness {
  const state = makeState(initialUser);
  const prisma = makeFakePrisma(state);
  const mailerSend = vi.fn().mockResolvedValue({ messageId: null });
  const mailer = makeMailer(mailerSend);
  const audit = makeAudit();
  const clock = new FixedClock('2026-05-11T12:00:00.000Z');
  const tokens = new PasswordResetTokenStore();
  const revokeAllForUser = vi.fn().mockResolvedValue(3);
  const refresh = makeRefreshTokenService(revokeAllForUser);
  const service = new PasswordResetService(
    prisma,
    makeConfig(),
    makeFastHasher(),
    tokens,
    mailer,
    refresh,
    audit,
    clock,
  );
  return { service, state, mailerSend, audit, clock, tokens, revokeAllForUser };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// requestReset
// ---------------------------------------------------------------------------

describe('PasswordResetService.requestReset', () => {
  it('issues a token, sends the auth.reset email, and writes an audit row', async () => {
    const h = makeHarness();

    const result = await h.service.requestReset({
      email: 'Owner@Example.MX',
    });

    expect(result).toEqual({ ok: true });
    expect(h.mailerSend).toHaveBeenCalledTimes(1);

    const call = h.mailerSend.mock.calls[0]?.[0] as {
      to: string;
      template: string;
      data: {
        displayName: string;
        resetUrl: string;
        expiresInMinutes: number;
      };
    };
    expect(call.to).toBe('owner@example.mx');
    expect(call.template).toBe('auth.reset');
    expect(call.data.displayName).toBe('Owner');
    expect(call.data.expiresInMinutes).toBe(60);
    expect(call.data.resetUrl).toMatch(
      /^http:\/\/localhost:5173\/reset-password\?token=[A-Za-z0-9_%-]+$/,
    );

    expect(h.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.password.reset.requested',
        targetType: 'User',
        targetId: 'user-1',
        accountId: 'acc-1',
      }),
    );
  });

  it('is a silent no-op when the email does not resolve to a user (enumeration resistance)', async () => {
    const h = makeHarness();

    const result = await h.service.requestReset({
      email: 'nobody@example.mx',
    });

    expect(result).toEqual({ ok: true });
    expect(h.mailerSend).not.toHaveBeenCalled();
    expect(h.audit.log).not.toHaveBeenCalled();
    // The token store must not have any entry either — we never
    // want to leak existence via side-channel (e.g. memory
    // pressure, later endpoint behavior).
    expect(h.tokens.findActiveByUserId('user-1', h.clock.now())).toBeNull();
  });

  it('reuses the active token within 60 s and skips the mailer', async () => {
    const h = makeHarness();
    await h.service.requestReset({ email: 'owner@example.mx' });
    h.mailerSend.mockClear();
    h.clock.advance(30_000);

    const result = await h.service.requestReset({
      email: 'owner@example.mx',
    });

    expect(result).toEqual({ ok: true });
    expect(h.mailerSend).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// confirmReset
// ---------------------------------------------------------------------------

describe('PasswordResetService.confirmReset', () => {
  it('updates password + bumps permVersion + revokes refresh tokens + audits', async () => {
    const h = makeHarness();
    const issued = h.tokens.issue('user-1', 60, h.clock.now());

    const before = h.state.users.get('user-1');
    if (before === undefined) throw new Error('user-1 missing');
    const beforeHash = before.passwordHash;
    const beforePermVersion = before.permVersion;

    const result = await h.service.confirmReset({
      token: issued.token,
      newPassword: 'correct horse battery staple',
    });

    expect(result).toEqual({ ok: true });
    const after = h.state.users.get('user-1');
    if (after === undefined) throw new Error('user-1 missing after');
    expect(after.passwordHash).not.toBe(beforeHash);
    expect(after.passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(after.permVersion).toBe(beforePermVersion + 1);

    expect(h.revokeAllForUser).toHaveBeenCalledWith('user-1', expect.anything());

    expect(h.audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.password.reset.completed',
        targetType: 'User',
        targetId: 'user-1',
        accountId: 'acc-1',
      }),
      expect.anything(),
    );
  });

  it('rejects an unknown token with AUTH_PASSWORD_RESET_INVALID', async () => {
    const h = makeHarness();

    const err = await h.service
      .confirmReset({
        token: 'never-issued',
        newPassword: 'passwordgood',
      })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthPasswordResetInvalidError);
    expect((err as AuthPasswordResetInvalidError).code).toBe(
      ErrorCodes.AUTH_PASSWORD_RESET_INVALID,
    );
    // Must not touch user state when the token is invalid.
    expect(h.state.userUpdates).toHaveLength(0);
    expect(h.revokeAllForUser).not.toHaveBeenCalled();
  });

  it('rejects an expired token', async () => {
    const h = makeHarness();
    const issued = h.tokens.issue('user-1', 1, h.clock.now()); // 1-minute TTL
    h.clock.advance(2 * 60 * 1000);

    await expect(
      h.service.confirmReset({
        token: issued.token,
        newPassword: 'passwordgood',
      }),
    ).rejects.toBeInstanceOf(AuthPasswordResetInvalidError);
  });

  it('rejects a consumed token on replay', async () => {
    const h = makeHarness();
    const issued = h.tokens.issue('user-1', 60, h.clock.now());
    await h.service.confirmReset({
      token: issued.token,
      newPassword: 'passwordgood',
    });

    await expect(
      h.service.confirmReset({
        token: issued.token,
        newPassword: 'anotherpassword',
      }),
    ).rejects.toBeInstanceOf(AuthPasswordResetInvalidError);
  });

  it('rejects an empty token up-front', async () => {
    const h = makeHarness();

    await expect(
      h.service.confirmReset({ token: '', newPassword: 'passwordgood' }),
    ).rejects.toBeInstanceOf(AuthPasswordResetInvalidError);
  });
});
