/**
 * `LoginService` — authenticate an email + password pair (task 8.4).
 *
 * Design refs: §1.7 (auth token strategy + timing-safe credential check).
 * Requirement refs: 1.4 (credentials → tokens), 1.5 (Argon2id verify),
 *                   4.3 / 5.3.1 (disabled users cannot authenticate).
 *
 * Contract:
 *   - `authenticate({ email, password })` → `{ userId, accountId, permVersion }`
 *     on success. Callers (the controller) turn the result into signed
 *     access + rotated refresh tokens.
 *   - Any failure path — unknown email, wrong password, soft-deleted /
 *     disabled user — surfaces as `AuthInvalidCredentialsError`
 *     (`code: AUTH_INVALID_CREDENTIALS`, HTTP 401). The platform
 *     deliberately returns ONE error for every negative outcome so an
 *     attacker cannot enumerate existing emails by response shape.
 *
 * Timing-safety:
 *   When the user row is missing we still run `PasswordHasherService.verify`
 *   against a stable dummy Argon2id digest so the request CPU profile
 *   matches the happy path (~100 ms at OWASP floor params). Without this,
 *   a fast-reject "user not found" branch would leak existence via
 *   response latency.
 *
 *   The dummy digest is minted ONCE at module init from a random password
 *   — good enough to exercise the same argon2 params as real verifies.
 */

import { Injectable, type OnModuleInit } from '@nestjs/common';
import { randomBytes } from 'node:crypto';

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';
import { UserRepository } from '../repositories/user.repository';
import { PasswordHasherService } from './password-hasher.service';
import { TotpService } from './totp.service';

/**
 * Shape surfaced on successful authentication. The controller uses it to
 * mint an access JWT (via `TokenSignerService`) and a refresh token
 * (via `RefreshTokenService.issue`), then sets both as cookies.
 */
export interface AuthenticatedPrincipal {
  userId: string;
  accountId: string;
  permVersion: number;
}

/**
 * Thrown for every negative outcome of `authenticate` — unknown email,
 * wrong password, disabled user. The single error code is deliberate
 * (design §1.7 + OWASP ASVS V2.2.1) so attackers cannot distinguish
 * "no such user" from "wrong password".
 */
export class AuthInvalidCredentialsError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUTH_INVALID_CREDENTIALS;
  readonly httpStatus = 401;
}

/**
 * Surfaced from higher layers (future rate-limiter, MFA flow) when a
 * valid credential pair belongs to an explicitly disabled user and the
 * product decides to reveal the distinct state. Not used by
 * `authenticate` itself — the login path still returns the generic
 * `AUTH_INVALID_CREDENTIALS` to avoid enumeration. Exported so later
 * tasks (e.g. admin flow) have a dedicated code available.
 */
export class AuthUserDisabledError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUTH_USER_DISABLED;
  readonly httpStatus = 401;
}

/**
 * Thrown when a user has MFA enrolled (non-NULL `mfaSecret` + non-NULL
 * `mfaEnabledAt`) and the login attempt presented a valid
 * email/password pair without a TOTP code. The controller surfaces
 * this as HTTP 401 with code `AUTH_MFA_REQUIRED`; the frontend then
 * re-prompts for the 6-digit code and retries `/auth/login` with the
 * `totpToken` field populated.
 *
 * An INVALID totp is deliberately mapped back to the generic
 * `AuthInvalidCredentialsError` — same enumeration-resistance
 * reasoning as the "wrong password" branch.
 */
export class AuthMfaRequiredError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUTH_MFA_REQUIRED;
  readonly httpStatus = 401;
}

@Injectable()
export class LoginService implements OnModuleInit {
  /**
   * Stable Argon2id digest used to keep "user not found" paths on the
   * same CPU profile as a real verify. Minted once during
   * `onModuleInit`; the underlying plaintext is a random 32-byte
   * base64url string nobody ever sees, so no real password ever
   * matches.
   */
  private dummyHash: string | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasherService,
    private readonly totp: TotpService,
  ) {}

  async onModuleInit(): Promise<void> {
    // Pre-compute the dummy digest so the first "unknown email" request
    // doesn't pay a one-time ~100 ms penalty the happy path doesn't. The
    // hash is derived from a process-local random value; it never
    // matches any real password and never leaves memory.
    this.dummyHash = await this.hasher.hash(
      randomBytes(32).toString('base64url'),
    );
  }

  /**
   * Verify the presented credentials. Returns the authenticated
   * principal on success; throws `AuthInvalidCredentialsError` on any
   * failure, with argon2 verification always executed so the two
   * branches have indistinguishable response latencies.
   *
   * MFA branch (task 8.8, requirement 1.10):
   *   - If the user has enrolled TOTP (non-NULL `mfaSecret` AND
   *     non-NULL `mfaEnabledAt`), the login requires a matching
   *     6-digit code in `input.totpToken`.
   *   - Missing code → `AuthMfaRequiredError` (401,
   *     `AUTH_MFA_REQUIRED`). The frontend re-prompts and retries.
   *   - Invalid code → `AuthInvalidCredentialsError` (401,
   *     `AUTH_INVALID_CREDENTIALS`). Same enumeration-resistance
   *     reasoning as the "wrong password" branch.
   */
  async authenticate(input: {
    email: string;
    password: string;
    totpToken?: string;
  }): Promise<AuthenticatedPrincipal> {
    // DTO already lower-cased the email, but the service is the module
    // boundary — belt-and-suspenders normalization keeps any future
    // non-DTO caller from accidentally bypassing it.
    const normalizedEmail = input.email.trim().toLowerCase();

    const user =
      normalizedEmail.length === 0
        ? null
        : await this.users.findForLogin(normalizedEmail);

    // Timing-safe fallback: still run argon2 against the dummy digest
    // so "no such user" takes the same wall-clock as "wrong password".
    const hashToCheck = user?.passwordHash ?? this.getDummyHash();
    const passwordOk = await this.hasher.verify(hashToCheck, input.password);

    if (user === null || user === undefined || !passwordOk) {
      throw new AuthInvalidCredentialsError('Invalid email or password.');
    }

    if (user.disabledAt !== null) {
      // Disabled users surface as the same generic credential error —
      // enumeration resistance — even though we know the distinct
      // reason. The internal log line (handled by the global filter
      // at warn level) keeps operational visibility.
      throw new AuthInvalidCredentialsError('Invalid email or password.', {
        reason: 'user_disabled',
      });
    }

    // MFA branch (task 8.8). A user is considered "MFA-enabled" only
    // when BOTH `mfaSecret` and `mfaEnabledAt` are populated — the
    // enrollment flow (Phase 2) will set `mfaSecret` during the
    // "scan QR, confirm first code" exchange and only flip
    // `mfaEnabledAt` on successful confirmation.
    if (user.mfaSecret !== null && user.mfaEnabledAt !== null) {
      const presented =
        typeof input.totpToken === 'string' ? input.totpToken : '';
      if (presented.length === 0) {
        // Client did not present a code. Signal with a distinct code
        // so the frontend can render the MFA challenge UI rather than
        // the "wrong password" banner.
        throw new AuthMfaRequiredError('MFA code required.');
      }
      const ok = this.totp.verify(user.mfaSecret, presented);
      if (!ok) {
        throw new AuthInvalidCredentialsError('Invalid email or password.', {
          reason: 'mfa_invalid',
        });
      }
    }

    return {
      userId: user.id,
      accountId: user.accountId,
      permVersion: user.permVersion,
    };
  }

  /**
   * Lazily mint the dummy digest if `onModuleInit` has not run (e.g.
   * tests that construct the service directly). Tests can also pre-set
   * it by calling `onModuleInit` explicitly.
   */
  private getDummyHash(): string {
    const digest = this.dummyHash;
    if (digest === undefined) {
      throw new Error(
        'LoginService.onModuleInit has not been called; dummy hash missing.',
      );
    }
    return digest;
  }
}
