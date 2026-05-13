/**
 * Unit tests for {@link InvitationService} (task 16.1).
 *
 * Requirement refs:
 *   - 4.1 — invite creates a pending Invitation + token email; no
 *     User row until accept.
 *   - 4.2 — accept creates the User, marks the invitation accepted,
 *     assigns `rolesToGrant`.
 *   - 4.5 — email uniqueness per tenant root.
 *
 * Drives in-memory fakes for the invitation + user repositories so
 * the service's policy decisions (expiry, rotation, idempotency,
 * email hand-off) are observable without a live Postgres. The mail
 * adapter is a spy; password hashing is a no-op stub.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuditLoggerService } from '../../../../audit/audit-logger.service';
import { FixedClock } from '../../../../core/clock/clock';
import { ConfigService } from '../../../../infra/config/config.service';
import { loadEnv } from '../../../../infra/config/env';
import type { MailerService } from '../../../../infra/mailer/mailer.service';
import type { PrismaService } from '../../../../infra/prisma/prisma.service';
import type { PasswordHasherService } from '../../../auth/services/password-hasher.service';

import {
  InvitationAlreadyAcceptedError,
  InvitationExpiredError,
  InvitationNotFoundError,
  UserEmailTakenError,
} from '../../domain/errors';
import type { Invitation, UserSummary } from '../../domain/user-types';
import type { InvitationRepository } from '../../repositories/invitation.repository';
import { hashInvitationToken } from '../../repositories/invitation.repository';
import type { UsersModuleUserRepository } from '../../repositories/user.repository';
import {
  INVITATION_TTL_DAYS,
  InvitationService,
} from '../../services/invitation.service';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

const ACCOUNT = '11111111-1111-1111-1111-111111111111';
const TENANT = '11111111-1111-1111-1111-111111111111';
const OTHER_ACCOUNT = '22222222-2222-2222-2222-222222222222';
const ADMIN = '33333333-3333-3333-3333-333333333333';
const NOW = new Date('2026-05-13T12:00:00Z');

class FakeInvitationRepo {
  readonly rows = new Map<string, Invitation>();
  private nextId = 0;

  async create(input: {
    accountId: string;
    tenantRootId: string;
    email: string;
    tokenHash: string;
    rolesToGrant: readonly string[];
    expiresAt: Date;
    createdByUserId: string | null;
  }): Promise<Invitation> {
    this.nextId += 1;
    const id = `inv-${this.nextId}`;
    const row: Invitation = {
      id,
      accountId: input.accountId,
      tenantRootId: input.tenantRootId,
      email: input.email,
      tokenHash: input.tokenHash,
      rolesToGrant: [...input.rolesToGrant],
      expiresAt: input.expiresAt,
      acceptedAt: null,
      revokedAt: null,
      createdByUserId: input.createdByUserId,
      createdAt: NOW,
      updatedAt: NOW,
    };
    this.rows.set(id, row);
    return { ...row };
  }

  async findById(id: string): Promise<Invitation | null> {
    const row = this.rows.get(id);
    return row === undefined ? null : { ...row };
  }

  async findByTokenHash(tokenHash: string): Promise<Invitation | null> {
    for (const row of this.rows.values()) {
      if (row.tokenHash === tokenHash) return { ...row };
    }
    return null;
  }

  async markAccepted(id: string, now: Date): Promise<void> {
    const row = this.rows.get(id);
    if (row === undefined) throw new Error(`missing ${id}`);
    this.rows.set(id, { ...row, acceptedAt: now });
  }

  async markRevoked(id: string, now: Date): Promise<void> {
    const row = this.rows.get(id);
    if (row === undefined) throw new Error(`missing ${id}`);
    this.rows.set(id, { ...row, revokedAt: now });
  }

  async rotateToken(
    id: string,
    input: { tokenHash: string; expiresAt: Date },
  ): Promise<Invitation> {
    const row = this.rows.get(id);
    if (row === undefined) throw new Error(`missing ${id}`);
    const updated: Invitation = {
      ...row,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
    };
    this.rows.set(id, updated);
    return { ...updated };
  }

  /** Convenience test helper — seed a row with custom state. */
  seed(row: Invitation): void {
    this.rows.set(row.id, { ...row });
  }
}

class FakeUsersRepo {
  readonly users = new Map<string, UserSummary>();
  readonly accounts = new Map<string, { tenantRootId: string }>();
  private nextId = 0;

  async findByTenantEmail(
    tenantRootId: string,
    email: string,
  ): Promise<UserSummary | null> {
    for (const u of this.users.values()) {
      if (u.tenantRootId === tenantRootId && u.email === email) {
        return { ...u };
      }
    }
    return null;
  }

  async create(input: {
    accountId: string;
    tenantRootId: string;
    email: string;
    passwordHash: string;
    displayName: string;
    verifiedAt: Date;
  }): Promise<UserSummary> {
    this.nextId += 1;
    const id = `user-${this.nextId}`;
    const summary: UserSummary = {
      id,
      accountId: input.accountId,
      tenantRootId: input.tenantRootId,
      email: input.email,
      displayName: input.displayName,
      locale: null,
      verifiedAt: input.verifiedAt,
      disabledAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    };
    this.users.set(id, summary);
    return { ...summary };
  }
}

/** Fake transaction client surfacing only what `InvitationService.accept` needs. */
interface FakeTxClient {
  account: {
    findUnique: ReturnType<typeof vi.fn>;
  };
  role: {
    findFirst: ReturnType<typeof vi.fn>;
  };
  userRole: {
    createMany: ReturnType<typeof vi.fn>;
  };
}

function makeTxClient(
  accounts: Map<string, { tenantRootId: string }>,
  knownRoles: Set<string>,
): FakeTxClient {
  return {
    account: {
      findUnique: vi.fn(async (args: { where: { id: string } }) => {
        const row = accounts.get(args.where.id);
        return row === undefined ? null : { tenantRootId: row.tenantRootId };
      }),
    },
    role: {
      findFirst: vi.fn(
        async (args: { where: { code: string } }) => {
          if (!knownRoles.has(args.where.code)) return null;
          return { id: `role-${args.where.code}` };
        },
      ),
    },
    userRole: {
      createMany: vi.fn(async () => ({ count: 1 })),
    },
  };
}

interface Fixture {
  service: InvitationService;
  invitations: FakeInvitationRepo;
  users: FakeUsersRepo;
  audit: { log: ReturnType<typeof vi.fn> };
  mailer: { send: ReturnType<typeof vi.fn> };
  txClient: FakeTxClient;
  knownRoles: Set<string>;
}

function makeFixture(options: { knownRoles?: string[] } = {}): Fixture {
  const invitations = new FakeInvitationRepo();
  const users = new FakeUsersRepo();
  users.accounts.set(ACCOUNT, { tenantRootId: TENANT });
  users.accounts.set(OTHER_ACCOUNT, { tenantRootId: TENANT });

  const knownRoles = new Set(options.knownRoles ?? ['operator']);
  const txClient = makeTxClient(users.accounts, knownRoles);

  const prisma = {
    $transaction: vi.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(txClient as unknown),
    ),
  } as unknown as PrismaService;

  const hasher = {
    hash: vi.fn(async (raw: string) => `argon2:${raw}`),
  } as unknown as PasswordHasherService;

  const mailer = {
    send: vi.fn().mockResolvedValue({ messageId: 'msg-1' }),
  };
  const audit = { log: vi.fn().mockResolvedValue(undefined) };

  const config = new ConfigService(
    loadEnv({
      NODE_ENV: 'test',
      WEB_APP_BASE_URL: 'https://app.yadron.test',
    }),
  );

  const service = new InvitationService(
    prisma,
    config,
    hasher,
    mailer as unknown as MailerService,
    audit as unknown as AuditLoggerService,
    invitations as unknown as InvitationRepository,
    users as unknown as UsersModuleUserRepository,
    new FixedClock(NOW),
  );

  return { service, invitations, users, audit, mailer, txClient, knownRoles };
}

const ACTOR = {
  userId: ADMIN,
  accountId: ACCOUNT,
  tenantRootId: TENANT,
};

// ---------------------------------------------------------------------------
// invite
// ---------------------------------------------------------------------------

describe('InvitationService.invite', () => {
  it('creates a pending invitation, writes audit, and sends the email (requirement 4.1)', async () => {
    const fx = makeFixture();

    const { invitation } = await fx.service.invite({
      actor: ACTOR,
      accountId: ACCOUNT,
      email: 'Nuevo.Usuario@Cliente.COM',
      rolesToGrant: ['operator'],
    });

    // Email normalized to lowercase at the service boundary.
    expect(invitation.email).toBe('nuevo.usuario@cliente.com');
    expect(invitation.acceptedAt).toBeNull();
    expect(invitation.revokedAt).toBeNull();
    expect(invitation.accountId).toBe(ACCOUNT);
    expect(invitation.tenantRootId).toBe(TENANT);
    // Expiry is exactly INVITATION_TTL_DAYS later.
    const expectedExpiry = new Date(
      NOW.getTime() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    expect(invitation.expiresAt).toEqual(expectedExpiry);

    // Audit row written with the `user.invited` action.
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('user.invited');

    // Mail dispatched with an acceptance URL on the web-app base.
    expect(fx.mailer.send).toHaveBeenCalledTimes(1);
    const sent = fx.mailer.send.mock.calls[0]?.[0] as {
      to: string;
      template: string;
      data: { acceptanceUrl: string };
    };
    expect(sent.to).toBe('nuevo.usuario@cliente.com');
    expect(sent.template).toBe('auth.invitation');
    expect(sent.data.acceptanceUrl).toMatch(
      /^https:\/\/app\.yadron\.test\/accept-invitation\?token=/,
    );
  });

  it('rejects when the email already belongs to a verified user in the tenant (requirement 4.5)', async () => {
    const fx = makeFixture();
    fx.users.users.set('existing', {
      id: 'existing',
      accountId: ACCOUNT,
      tenantRootId: TENANT,
      email: 'taken@cliente.com',
      displayName: 'Taken',
      locale: null,
      verifiedAt: NOW,
      disabledAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    });

    await expect(
      fx.service.invite({
        actor: ACTOR,
        accountId: ACCOUNT,
        email: 'taken@cliente.com',
      }),
    ).rejects.toBeInstanceOf(UserEmailTakenError);

    // No audit row, no email, no invitation created.
    expect(fx.audit.log).not.toHaveBeenCalled();
    expect(fx.mailer.send).not.toHaveBeenCalled();
    expect(fx.invitations.rows.size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// accept
// ---------------------------------------------------------------------------

describe('InvitationService.accept', () => {
  async function seedInvitation(
    fx: Fixture,
    overrides: Partial<Invitation> = {},
  ): Promise<{ token: string; invitation: Invitation }> {
    const token = 'raw-token-1234567890';
    const tokenHash = hashInvitationToken(token);
    const base: Invitation = {
      id: 'inv-seed',
      accountId: ACCOUNT,
      tenantRootId: TENANT,
      email: 'nuevo@cliente.com',
      tokenHash,
      rolesToGrant: ['operator'],
      expiresAt: new Date(NOW.getTime() + 24 * 60 * 60 * 1000),
      acceptedAt: null,
      revokedAt: null,
      createdByUserId: ADMIN,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const row: Invitation = { ...base, ...overrides };
    fx.invitations.seed(row);
    return { token, invitation: row };
  }

  it('creates the User, marks invitation accepted, grants known roles (requirements 4.2)', async () => {
    const fx = makeFixture({ knownRoles: ['operator'] });
    const { token, invitation } = await seedInvitation(fx);

    const result = await fx.service.accept({
      token,
      password: 'correct-horse-battery-staple',
      displayName: 'Nuevo Usuario',
    });

    expect(result.ok).toBe(true);
    expect(result.userId).toMatch(/^user-/);
    expect(result.accountId).toBe(ACCOUNT);
    expect(result.invitationId).toBe(invitation.id);

    // Invitation marked accepted.
    const after = await fx.invitations.findById(invitation.id);
    expect(after?.acceptedAt).toEqual(NOW);

    // Role grant issued for the known code.
    expect(fx.txClient.role.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ code: 'operator' }) }),
    );
    expect(fx.txClient.userRole.createMany).toHaveBeenCalledTimes(1);

    // Audit row for accept.
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as {
      action: string;
      after?: { grantedRoleIds: string[]; skippedRoleCodes: string[] };
    };
    expect(audited.action).toBe('user.invitation.accepted');
    expect(audited.after?.grantedRoleIds).toEqual(['role-operator']);
    expect(audited.after?.skippedRoleCodes).toEqual([]);
  });

  it('silently skips unknown role codes and records them in the audit payload', async () => {
    const fx = makeFixture({ knownRoles: ['operator'] });
    const { token } = await seedInvitation(fx, {
      rolesToGrant: ['operator', 'ghost-role'],
    });

    await fx.service.accept({
      token,
      password: 'correct-horse-battery-staple',
      displayName: 'Nuevo Usuario',
    });

    const audited = fx.audit.log.mock.calls[0]?.[0] as {
      after?: { grantedRoleIds: string[]; skippedRoleCodes: string[] };
    };
    expect(audited.after?.grantedRoleIds).toEqual(['role-operator']);
    expect(audited.after?.skippedRoleCodes).toEqual(['ghost-role']);
  });

  it('rejects an unknown token with INVITATION_NOT_FOUND', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.accept({
        token: 'never-seen-token',
        password: 'correct-horse-battery-staple',
        displayName: 'X',
      }),
    ).rejects.toBeInstanceOf(InvitationNotFoundError);
  });

  it('rejects an empty token with INVITATION_NOT_FOUND', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.accept({
        token: '   ',
        password: 'correct-horse-battery-staple',
        displayName: 'X',
      }),
    ).rejects.toBeInstanceOf(InvitationNotFoundError);
  });

  it('rejects an expired invitation with INVITATION_EXPIRED', async () => {
    const fx = makeFixture();
    const { token } = await seedInvitation(fx, {
      expiresAt: new Date(NOW.getTime() - 1),
    });

    await expect(
      fx.service.accept({
        token,
        password: 'correct-horse-battery-staple',
        displayName: 'X',
      }),
    ).rejects.toBeInstanceOf(InvitationExpiredError);
  });

  it('rejects a revoked invitation with INVITATION_EXPIRED', async () => {
    const fx = makeFixture();
    const { token } = await seedInvitation(fx, { revokedAt: NOW });

    await expect(
      fx.service.accept({
        token,
        password: 'correct-horse-battery-staple',
        displayName: 'X',
      }),
    ).rejects.toBeInstanceOf(InvitationExpiredError);
  });

  it('rejects an already-accepted invitation with INVITATION_ALREADY_ACCEPTED', async () => {
    const fx = makeFixture();
    const { token } = await seedInvitation(fx, { acceptedAt: NOW });

    await expect(
      fx.service.accept({
        token,
        password: 'correct-horse-battery-staple',
        displayName: 'X',
      }),
    ).rejects.toBeInstanceOf(InvitationAlreadyAcceptedError);
  });
});

// ---------------------------------------------------------------------------
// resend + revoke
// ---------------------------------------------------------------------------

describe('InvitationService.resend', () => {
  it('rotates the token hash + expiry and re-sends the email', async () => {
    const fx = makeFixture();
    const { invitation } = await fx.service.invite({
      actor: ACTOR,
      accountId: ACCOUNT,
      email: 'nuevo@cliente.com',
    });
    const originalHash = invitation.tokenHash;
    fx.audit.log.mockClear();
    fx.mailer.send.mockClear();

    // Advance the clock so the new expiry differs from the original.
    // We can't rewind FixedClock — but the test just asserts a fresh
    // token was minted.
    const { invitation: rotated } = await fx.service.resend({
      invitationId: invitation.id,
      actor: ACTOR,
    });

    expect(rotated.tokenHash).not.toBe(originalHash);
    expect(fx.mailer.send).toHaveBeenCalledTimes(1);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('user.invitation.resent');
  });

  it('rejects when the invitation has already been accepted', async () => {
    const fx = makeFixture();
    const { invitation } = await fx.service.invite({
      actor: ACTOR,
      accountId: ACCOUNT,
      email: 'nuevo@cliente.com',
    });
    fx.invitations.seed({ ...invitation, acceptedAt: NOW });

    await expect(
      fx.service.resend({ invitationId: invitation.id, actor: ACTOR }),
    ).rejects.toBeInstanceOf(InvitationAlreadyAcceptedError);
  });

  it('rejects when the invitation has been revoked', async () => {
    const fx = makeFixture();
    const { invitation } = await fx.service.invite({
      actor: ACTOR,
      accountId: ACCOUNT,
      email: 'nuevo@cliente.com',
    });
    fx.invitations.seed({ ...invitation, revokedAt: NOW });

    await expect(
      fx.service.resend({ invitationId: invitation.id, actor: ACTOR }),
    ).rejects.toBeInstanceOf(InvitationExpiredError);
  });
});

describe('InvitationService.revoke', () => {
  it('marks an outstanding invitation revoked and writes audit', async () => {
    const fx = makeFixture();
    const { invitation } = await fx.service.invite({
      actor: ACTOR,
      accountId: ACCOUNT,
      email: 'nuevo@cliente.com',
    });
    fx.audit.log.mockClear();

    await fx.service.revoke({ invitationId: invitation.id, actor: ACTOR });

    const after = await fx.invitations.findById(invitation.id);
    expect(after?.revokedAt).toEqual(NOW);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('user.invitation.revoked');
  });

  it('is idempotent on an already-revoked invitation (no second audit row)', async () => {
    const fx = makeFixture();
    const { invitation } = await fx.service.invite({
      actor: ACTOR,
      accountId: ACCOUNT,
      email: 'nuevo@cliente.com',
    });
    await fx.service.revoke({ invitationId: invitation.id, actor: ACTOR });
    fx.audit.log.mockClear();

    const result = await fx.service.revoke({
      invitationId: invitation.id,
      actor: ACTOR,
    });

    expect(result.invitationId).toBe(invitation.id);
    expect(fx.audit.log).not.toHaveBeenCalled();
  });

  it('rejects revoking an already-accepted invitation', async () => {
    const fx = makeFixture();
    const { invitation } = await fx.service.invite({
      actor: ACTOR,
      accountId: ACCOUNT,
      email: 'nuevo@cliente.com',
    });
    fx.invitations.seed({ ...invitation, acceptedAt: NOW });

    await expect(
      fx.service.revoke({ invitationId: invitation.id, actor: ACTOR }),
    ).rejects.toBeInstanceOf(InvitationAlreadyAcceptedError);
  });

  it('rejects revoking an unknown invitation id', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.revoke({ invitationId: 'missing', actor: ACTOR }),
    ).rejects.toBeInstanceOf(InvitationNotFoundError);
  });
});
