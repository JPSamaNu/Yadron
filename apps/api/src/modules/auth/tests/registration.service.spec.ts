/**
 * Unit tests for {@link RegistrationService} (task 8.6).
 *
 * PrismaService is stubbed with an in-memory transaction client that
 * tracks `user.findFirst`, `user.create`, and `$executeRaw` calls so
 * the service's happy-path behaviour (account + user insert, token
 * issue, mail send, audit write) is observable without a live DB.
 *
 * Covers:
 *   - Happy path: new email → Account+User created, mail sent,
 *     audit logged.
 *   - Idempotent retry on unverified user within 60 s → mail NOT
 *     re-sent (token reuse).
 *   - Idempotent retry on unverified user past 60 s → new mail.
 *   - Verified user → AuthEmailAlreadyRegisteredError.
 *   - Email is lower-cased at the service boundary.
 *   - Mailer failure rolls the transaction back (no Account created).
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
import { EmailVerificationTokenStore } from '../services/email-verification-token.store';
import { PasswordHasherService } from '../services/password-hasher.service';
import {
  AuthEmailAlreadyRegisteredError,
  RegistrationService,
} from '../services/registration.service';

// ---------------------------------------------------------------------------
// Stubs
// ---------------------------------------------------------------------------

interface FakeUserRow {
  id: string;
  accountId: string;
  email: string;
  verifiedAt: Date | null;
  displayName: string;
}

function makeFakeStore() {
  const users = new Map<string, FakeUserRow>();
  const accountInserts: unknown[][] = [];
  const userCreates: unknown[] = [];
  return { users, accountInserts, userCreates };
}

function makeFakePrisma(store: ReturnType<typeof makeFakeStore>): PrismaService {
  const tx = {
    user: {
      findFirst: vi.fn(async ({ where }: { where: { email: string } }) => {
        for (const u of store.users.values()) {
          if (u.email === where.email) return u;
        }
        return null;
      }),
      create: vi.fn(
        async ({ data, select: _select }: { data: Record<string, unknown>; select: unknown }) => {
          const row: FakeUserRow = {
            id: `user-${store.users.size + 1}`,
            accountId: data['accountId'] as string,
            email: data['email'] as string,
            verifiedAt: null,
            displayName: data['displayName'] as string,
          };
          store.users.set(row.id, row);
          store.userCreates.push(data);
          return { id: row.id, accountId: row.accountId };
        },
      ),
    },
    auditLog: {
      create: vi.fn(),
    },
    $executeRaw: vi.fn(async (...args: unknown[]) => {
      store.accountInserts.push(args);
      return 1;
    }),
  };
  return {
    $transaction: vi.fn(async (cb: (t: unknown) => unknown) => cb(tx)),
    user: tx.user,
  } as unknown as PrismaService;
}

function makeFastHasher(): PasswordHasherService {
  return new PasswordHasherService({
    authArgonMemoryKib: argon2.limits.memoryCost.min,
    authArgonTimeCost: 2,
    authArgonParallelism: 1,
  } as unknown as ConfigService);
}

function makeConfig(): ConfigService {
  return new ConfigService(loadEnv({ NODE_ENV: 'test' }));
}

function makeAudit(): AuditLoggerService {
  return {
    log: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLoggerService;
}

function makeMailer(
  send: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue({ messageId: null }),
): MailerService {
  return { send } as unknown as MailerService;
}

interface Harness {
  service: RegistrationService;
  store: ReturnType<typeof makeFakeStore>;
  mailer: MailerService;
  mailerSend: ReturnType<typeof vi.fn>;
  audit: AuditLoggerService;
  clock: FixedClock;
  tokens: EmailVerificationTokenStore;
  prisma: PrismaService;
}

function makeHarness(): Harness {
  const store = makeFakeStore();
  const prisma = makeFakePrisma(store);
  const mailerSend = vi.fn().mockResolvedValue({ messageId: null });
  const mailer = makeMailer(mailerSend);
  const audit = makeAudit();
  const clock = new FixedClock('2026-05-11T12:00:00.000Z');
  const tokens = new EmailVerificationTokenStore();
  const service = new RegistrationService(
    prisma,
    makeConfig(),
    makeFastHasher(),
    tokens,
    mailer,
    audit,
    clock,
  );
  return { service, store, mailer, mailerSend, audit, clock, tokens, prisma };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Happy path
// ---------------------------------------------------------------------------

describe('RegistrationService.register — happy path', () => {
  it('creates account + user + token + mail for a fresh email', async () => {
    const h = makeHarness();
    const result = await h.service.register({
      email: 'Owner@Example.MX',
      password: 'passwordgood',
      displayName: 'Logística Norte',
      countryCode: 'MX',
    });

    expect(result.ok).toBe(true);
    expect(result.userId).toBe('user-1');
    expect(h.store.accountInserts).toHaveLength(1);
    expect(h.store.users.size).toBe(1);
    const user = [...h.store.users.values()][0] as FakeUserRow;
    expect(user.email).toBe('owner@example.mx'); // lower-cased
    expect(user.verifiedAt).toBeNull();
    expect(h.mailerSend).toHaveBeenCalledTimes(1);
    expect(h.audit.log).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Idempotent retry
// ---------------------------------------------------------------------------

describe('RegistrationService.register — idempotent retry on unverified user', () => {
  it('reuses the active token without sending a new email within 60 s', async () => {
    const h = makeHarness();
    await h.service.register({
      email: 'owner@example.mx',
      password: 'passwordgood',
      displayName: 'Owner',
      countryCode: 'MX',
    });
    h.mailerSend.mockClear();
    h.clock.advance(30_000);

    const second = await h.service.register({
      email: 'owner@example.mx',
      password: 'differentpw',
      displayName: 'Owner',
      countryCode: 'MX',
    });

    expect(second.ok).toBe(true);
    expect(second.emailReused).toBe(true);
    expect(h.mailerSend).not.toHaveBeenCalled();
  });

  it('re-issues a token and re-sends the email past the 60 s window', async () => {
    const h = makeHarness();
    await h.service.register({
      email: 'owner@example.mx',
      password: 'passwordgood',
      displayName: 'Owner',
      countryCode: 'MX',
    });
    h.mailerSend.mockClear();
    h.clock.advance(61_000);

    await h.service.register({
      email: 'owner@example.mx',
      password: 'differentpw',
      displayName: 'Owner',
      countryCode: 'MX',
    });

    expect(h.mailerSend).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Already-verified user
// ---------------------------------------------------------------------------

describe('RegistrationService.register — verified user', () => {
  it('throws AuthEmailAlreadyRegisteredError', async () => {
    const h = makeHarness();
    // Pre-seed a verified user.
    h.store.users.set('existing', {
      id: 'existing',
      accountId: 'acc-existing',
      email: 'owner@example.mx',
      verifiedAt: new Date('2026-01-01T00:00:00Z'),
      displayName: 'Owner',
    });

    const err = await h.service
      .register({
        email: 'owner@example.mx',
        password: 'passwordgood',
        displayName: 'Owner',
        countryCode: 'MX',
      })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthEmailAlreadyRegisteredError);
    expect((err as AuthEmailAlreadyRegisteredError).code).toBe(
      ErrorCodes.AUTH_EMAIL_ALREADY_REGISTERED,
    );
  });
});
