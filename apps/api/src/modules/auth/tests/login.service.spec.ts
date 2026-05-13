/**
 * Unit tests for {@link LoginService} (task 8.4).
 *
 * Contract (design §1.7, requirements 1.4 + 4.3):
 *   - `authenticate({ email, password })` returns the principal on
 *     success (`{ userId, accountId, permVersion }`).
 *   - Unknown email, wrong password, and disabled user ALL surface as
 *     the single `AuthInvalidCredentialsError` — enumeration resistance.
 *   - Timing safety: the argon2 verify runs even when the user row is
 *     missing so response latency does not leak existence.
 *
 * `PasswordHasherService` is exercised for real on the happy path but
 * stubbed for the timing-safety and disabled-user tests so the suite
 * stays fast. The hasher stub mirrors the real contract:
 * `hash(p) -> digest; verify(digest, p) -> true iff digest was for p`.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorCodes } from '../../../errors/error-codes';
import { ConfigService } from '../../../infra/config/config.service';
import { loadEnv } from '../../../infra/config/env';
import type { LoginUserRow } from '../repositories/user.repository';
import { UserRepository } from '../repositories/user.repository';
import {
  AuthInvalidCredentialsError,
  AuthMfaRequiredError,
  LoginService,
} from '../services/login.service';
import { PasswordHasherService } from '../services/password-hasher.service';
import { TotpService } from '../services/totp.service';
import * as argon2 from 'argon2';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Fast hasher — OWASP floor would push the suite over 30 s end to
 * end. We use argon2's own `limits.memoryCost.min` (currently 8 KiB)
 * + 2 iterations + 1 lane, matching the technique the password-hasher
 * suite already uses.
 */
function makeFastHasher(): PasswordHasherService {
  const stubConfig = {
    authArgonMemoryKib: argon2.limits.memoryCost.min,
    authArgonTimeCost: 2,
    authArgonParallelism: 1,
  } as unknown as ConfigService;
  return new PasswordHasherService(stubConfig);
}

interface StubUsers {
  repo: UserRepository;
  findForLogin: ReturnType<typeof vi.fn>;
}

function makeStubUsers(): StubUsers {
  const findForLogin = vi.fn<
    (email: string) => Promise<LoginUserRow | null>
  >();
  const repo = {
    findForLogin,
    findById: vi.fn(),
  } as unknown as UserRepository;
  return { repo, findForLogin };
}

async function makeService(
  overrides: { totp?: TotpService } = {},
): Promise<{
  service: LoginService;
  hasher: PasswordHasherService;
  users: StubUsers;
  totp: TotpService;
}> {
  const hasher = makeFastHasher();
  const users = makeStubUsers();
  const totp = overrides.totp ?? new TotpService();
  const service = new LoginService(users.repo, hasher, totp);
  await service.onModuleInit();
  return { service, hasher, users, totp };
}

const EMAIL = 'owner@example.mx';
const PASSWORD = 'correct horse battery staple';

async function buildUserRow(
  hasher: PasswordHasherService,
  overrides: Partial<LoginUserRow> = {},
): Promise<LoginUserRow> {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    accountId: '00000000-0000-0000-0000-000000000002',
    permVersion: 3,
    disabledAt: null,
    passwordHash: await hasher.hash(PASSWORD),
    mfaSecret: null,
    mfaEnabledAt: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Happy path
// ---------------------------------------------------------------------------

describe('LoginService.authenticate — happy path', () => {
  it('returns the principal for a valid email + password match', async () => {
    const { service, hasher, users } = await makeService();
    const row = await buildUserRow(hasher);
    users.findForLogin.mockResolvedValue(row);

    const principal = await service.authenticate({
      email: EMAIL,
      password: PASSWORD,
    });

    expect(principal).toEqual({
      userId: row.id,
      accountId: row.accountId,
      permVersion: row.permVersion,
    });
    // Email normalization: repo received lower-case regardless of input.
    expect(users.findForLogin).toHaveBeenCalledWith(EMAIL);
  });

  it('normalizes the presented email to lower-case before lookup', async () => {
    const { service, hasher, users } = await makeService();
    users.findForLogin.mockResolvedValue(await buildUserRow(hasher));

    await service.authenticate({
      email: '  OWNER@EXAMPLE.MX  ',
      password: PASSWORD,
    });

    expect(users.findForLogin).toHaveBeenCalledWith('owner@example.mx');
  });
});

// ---------------------------------------------------------------------------
// Failure modes — single error code
// ---------------------------------------------------------------------------

describe('LoginService.authenticate — failure modes', () => {
  it('unknown email surfaces as AUTH_INVALID_CREDENTIALS', async () => {
    const { service, users } = await makeService();
    users.findForLogin.mockResolvedValue(null);

    const err = await service
      .authenticate({ email: 'ghost@example.mx', password: PASSWORD })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthInvalidCredentialsError);
    expect((err as AuthInvalidCredentialsError).code).toBe(
      ErrorCodes.AUTH_INVALID_CREDENTIALS,
    );
    expect((err as AuthInvalidCredentialsError).httpStatus).toBe(401);
  });

  it('wrong password surfaces as AUTH_INVALID_CREDENTIALS', async () => {
    const { service, hasher, users } = await makeService();
    users.findForLogin.mockResolvedValue(await buildUserRow(hasher));

    const err = await service
      .authenticate({ email: EMAIL, password: 'not-the-password' })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthInvalidCredentialsError);
    expect((err as AuthInvalidCredentialsError).code).toBe(
      ErrorCodes.AUTH_INVALID_CREDENTIALS,
    );
  });

  it('disabled user surfaces as AUTH_INVALID_CREDENTIALS (no enumeration)', async () => {
    const { service, hasher, users } = await makeService();
    users.findForLogin.mockResolvedValue(
      await buildUserRow(hasher, { disabledAt: new Date() }),
    );

    const err = await service
      .authenticate({ email: EMAIL, password: PASSWORD })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthInvalidCredentialsError);
    expect((err as AuthInvalidCredentialsError).code).toBe(
      ErrorCodes.AUTH_INVALID_CREDENTIALS,
    );
    // Internal details still record the distinct reason for logs.
    expect((err as AuthInvalidCredentialsError).details).toEqual({
      reason: 'user_disabled',
    });
  });

  it('empty email short-circuits to AUTH_INVALID_CREDENTIALS without a DB read', async () => {
    const { service, users } = await makeService();

    const err = await service
      .authenticate({ email: '   ', password: PASSWORD })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthInvalidCredentialsError);
    expect(users.findForLogin).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Timing safety — argon2 verify runs even on unknown-email branch
// ---------------------------------------------------------------------------

describe('LoginService.authenticate — timing safety', () => {
  it('runs hasher.verify against the dummy digest when no user is found', async () => {
    const hasher = makeFastHasher();
    const verifySpy = vi.spyOn(hasher, 'verify');
    const users = makeStubUsers();
    users.findForLogin.mockResolvedValue(null);
    const totp = new TotpService();
    const service = new LoginService(users.repo, hasher, totp);
    await service.onModuleInit();

    await service
      .authenticate({ email: EMAIL, password: PASSWORD })
      .catch(() => void 0);

    // The verify must be called exactly once with a real Argon2id
    // digest (starts with `$argon2id$`). That proves the
    // unknown-email branch ran the same argon2 work the happy path
    // would.
    expect(verifySpy).toHaveBeenCalledTimes(1);
    const [digestArg, pwArg] = verifySpy.mock.calls[0] ?? [];
    expect(digestArg).toMatch(/^\$argon2id\$/);
    expect(pwArg).toBe(PASSWORD);
  });

  it('dummy digest is stable across calls (minted once at init)', async () => {
    const hasher = makeFastHasher();
    const verifySpy = vi.spyOn(hasher, 'verify');
    const users = makeStubUsers();
    users.findForLogin.mockResolvedValue(null);
    const totp = new TotpService();
    const service = new LoginService(users.repo, hasher, totp);
    await service.onModuleInit();

    await service
      .authenticate({ email: EMAIL, password: 'a' })
      .catch(() => void 0);
    await service
      .authenticate({ email: 'other@example.mx', password: 'b' })
      .catch(() => void 0);

    const firstDigest = verifySpy.mock.calls[0]?.[0];
    const secondDigest = verifySpy.mock.calls[1]?.[0];
    expect(firstDigest).toBe(secondDigest);
  });
});

// ---------------------------------------------------------------------------
// MFA branch (task 8.8, requirement 1.10)
// ---------------------------------------------------------------------------

describe('LoginService.authenticate — MFA branch', () => {
  it('rejects with AUTH_MFA_REQUIRED when user has MFA enrolled and no token was presented', async () => {
    const { service, hasher, users } = await makeService();
    users.findForLogin.mockResolvedValue(
      await buildUserRow(hasher, {
        mfaSecret: 'JBSWY3DPEHPK3PXP', // valid base32, arbitrary value
        mfaEnabledAt: new Date('2026-01-01T00:00:00Z'),
      }),
    );

    const err = await service
      .authenticate({ email: EMAIL, password: PASSWORD })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthMfaRequiredError);
    expect((err as AuthMfaRequiredError).code).toBe(
      ErrorCodes.AUTH_MFA_REQUIRED,
    );
  });

  it('rejects with AUTH_INVALID_CREDENTIALS when MFA code is wrong', async () => {
    const totp = new TotpService();
    const { secret } = totp.generateSecret('user@example.mx');
    const { service, hasher, users } = await makeService({ totp });
    users.findForLogin.mockResolvedValue(
      await buildUserRow(hasher, {
        mfaSecret: secret,
        mfaEnabledAt: new Date(),
      }),
    );

    const err = await service
      .authenticate({
        email: EMAIL,
        password: PASSWORD,
        totpToken: '000000', // almost certainly wrong
      })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthInvalidCredentialsError);
  });

  it('succeeds when the TOTP code matches the current step', async () => {
    const totp = new TotpService();
    const { secret } = totp.generateSecret('user@example.mx');
    // Drive a real TOTP with otpauth to compute the expected current
    // step code and feed it into the service. Matches what a real
    // authenticator app would do.
    const OTPAuth = await import('otpauth');
    const liveTotp = new OTPAuth.TOTP({
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secret),
    });
    const token = liveTotp.generate();

    const { service, hasher, users } = await makeService({ totp });
    users.findForLogin.mockResolvedValue(
      await buildUserRow(hasher, {
        mfaSecret: secret,
        mfaEnabledAt: new Date(),
      }),
    );

    const principal = await service.authenticate({
      email: EMAIL,
      password: PASSWORD,
      totpToken: token,
    });

    expect(principal.userId).toBe('00000000-0000-0000-0000-000000000001');
  });

  it('skips the MFA check entirely when mfaEnabledAt is NULL even if mfaSecret is set', async () => {
    // Enrollment-in-progress state: a secret is stored but the user
    // has not yet confirmed the first code. The login flow must not
    // challenge until enrollment is complete (mfaEnabledAt set).
    const { service, hasher, users } = await makeService();
    users.findForLogin.mockResolvedValue(
      await buildUserRow(hasher, {
        mfaSecret: 'JBSWY3DPEHPK3PXP',
        mfaEnabledAt: null,
      }),
    );

    const principal = await service.authenticate({
      email: EMAIL,
      password: PASSWORD,
    });
    expect(principal.userId).toBe('00000000-0000-0000-0000-000000000001');
  });
});
