/**
 * `TokenSignerService` — Ed25519 access-token signer + verifier
 * (task 8.2, design §1.7, requirements 1.4 + 23.5).
 *
 * Single entry point for minting and verifying the short-lived
 * access tokens the cookie-based auth flow (task 8.4) places on every
 * response. Wraps `jose@5.9.6` at `EdDSA` / `Ed25519` so we get
 * constant-time signatures with 32-byte keys and no parameter tuning
 * (design §1.7 explicitly rules out HS256 + RS2048 for this role).
 *
 * Key material:
 *   - Production: `AUTH_JWT_PRIVATE_KEY_PEM` (PKCS#8) +
 *     `AUTH_JWT_PUBLIC_KEY_PEM` (SPKI) provided by the secret manager.
 *     Both must be set; either alone triggers the ephemeral fallback
 *     with a loud warning so a half-configured deploy doesn't
 *     silently ship unsigned-looking tokens.
 *   - Dev / tests: when the PEMs are unset, the service generates an
 *     ephemeral key pair at `onModuleInit` and logs a single warning.
 *     Ephemeral tokens are invalidated on restart, which is exactly
 *     what we want for unit suites and local hot-reload.
 *
 * Algorithm lock-down:
 *   - `verifyAccessToken` passes `algorithms: ['EdDSA']` to
 *     `jose.jwtVerify`. Anything else — `alg: none`, HS256 (shared
 *     secret), RS256 (RSA) — rejects with `AUTH_TOKEN_INVALID`.
 *   - We do NOT trust the JWT header's `alg` claim at verify time;
 *     the allow-list is the allow-list.
 */

import {
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  SignJWT,
  generateKeyPair,
  importPKCS8,
  importSPKI,
  jwtVerify,
  type KeyLike,
} from 'jose';

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';
import { ConfigService } from '../../../infra/config/config.service';

/**
 * Shape of the claim payload callers hand to `signAccessToken`, and
 * the shape `verifyAccessToken` returns after validation. Kept
 * narrow — the cookie-based auth controller (task 8.4) builds
 * `accountId` / `permVersion` from the authenticated session and
 * never trusts a client-supplied value.
 */
export interface AccessTokenPayload {
  /** User UUID — the token subject (`sub` claim). */
  userId: string;
  /** Tenant scope for downstream authorization filters. */
  accountId: string;
  /**
   * Monotonic counter bumped whenever the user's permission set
   * changes (role assignment, per-user override, account disable).
   * The permission guard (task 9.x) compares this against the
   * current DB value; stale tokens force a refresh. Design §1.7.
   */
  permVersion: number;
  /**
   * Optional OAuth-style scope narrowing (e.g. `read:tracking`).
   * Unused in P0 — reserved for Phase 2 when we start issuing
   * narrow-scope tokens for mobile / webhook consumers.
   */
  scope?: string[];
}

/**
 * `DomainError` subclass surfaced for every token-validation
 * failure — expired, tampered, wrong algorithm, missing claim,
 * unknown issuer, unknown audience. The HTTP filter renders it as
 * `{ code: 'AUTH_TOKEN_INVALID', ... }` with `httpStatus: 401`.
 */
export class AuthTokenInvalidError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUTH_TOKEN_INVALID;
  readonly httpStatus = 401;
}

@Injectable()
export class TokenSignerService implements OnModuleInit {
  private readonly logger = new Logger(TokenSignerService.name);
  private privateKey: KeyLike | undefined;
  private publicKey: KeyLike | undefined;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    await this.loadKeys();
  }

  /**
   * Mint a new access token. Claims:
   *   - `iss`, `aud` — from `ConfigService`.
   *   - `sub` — `input.userId`.
   *   - `exp`, `iat` — TTL from `authJwtAccessTtlSeconds`.
   *   - `jti` — fresh UUID, provided so the future denylist /
   *     refresh-rotation work (task 8.3) can key on it.
   *   - `accountId`, `permVersion`, `scope` — custom claims.
   */
  async signAccessToken(input: AccessTokenPayload): Promise<string> {
    await this.ensureKeys();
    const privateKey = this.privateKey;
    if (privateKey === undefined) {
      // Unreachable: ensureKeys guarantees both halves are set.
      throw new Error('TokenSignerService: private key not initialized.');
    }

    const jwt = new SignJWT({
      accountId: input.accountId,
      permVersion: input.permVersion,
      ...(input.scope !== undefined ? { scope: input.scope } : {}),
    })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer(this.config.authJwtIssuer)
      .setAudience(this.config.authJwtAudience)
      .setSubject(input.userId)
      .setIssuedAt()
      .setExpirationTime(`${this.config.authJwtAccessTtlSeconds}s`)
      .setJti(randomUUID());

    return jwt.sign(privateKey);
  }

  /**
   * Verify a bearer token. Returns the claim payload on success;
   * throws `AuthTokenInvalidError` for every failure mode (expired,
   * tampered, wrong alg, unknown iss/aud, missing claim). Never
   * returns null or empty — callers can assume a successful resolve
   * means "this token is trustworthy right now".
   */
  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    await this.ensureKeys();
    const publicKey = this.publicKey;
    if (publicKey === undefined) {
      throw new Error('TokenSignerService: public key not initialized.');
    }

    let verified;
    try {
      verified = await jwtVerify(token, publicKey, {
        algorithms: ['EdDSA'],
        issuer: this.config.authJwtIssuer,
        audience: this.config.authJwtAudience,
      });
    } catch (cause) {
      throw new AuthTokenInvalidError(
        `Access token rejected: ${(cause as Error).message}`,
        { reason: (cause as Error).name },
        cause,
      );
    }

    const claims = verified.payload;
    const sub = claims.sub;
    const accountId = claims['accountId'];
    const permVersion = claims['permVersion'];
    const scope = claims['scope'];

    if (typeof sub !== 'string' || sub.length === 0) {
      throw new AuthTokenInvalidError('Access token missing `sub` claim.');
    }
    if (typeof accountId !== 'string' || accountId.length === 0) {
      throw new AuthTokenInvalidError(
        'Access token missing `accountId` claim.',
      );
    }
    if (typeof permVersion !== 'number' || !Number.isFinite(permVersion)) {
      throw new AuthTokenInvalidError(
        'Access token missing or malformed `permVersion` claim.',
      );
    }

    const payload: AccessTokenPayload = {
      userId: sub,
      accountId,
      permVersion,
    };
    if (Array.isArray(scope)) {
      payload.scope = scope.filter((s): s is string => typeof s === 'string');
    }

    return payload;
  }

  // ------------------------------------------------------------------
  // Key material
  // ------------------------------------------------------------------

  /**
   * Load or generate the Ed25519 key pair. Split out from
   * `onModuleInit` so `signAccessToken` / `verifyAccessToken` can
   * self-heal in unit tests that instantiate the service without
   * going through Nest's lifecycle.
   */
  private async ensureKeys(): Promise<void> {
    if (this.privateKey !== undefined && this.publicKey !== undefined) {
      return;
    }
    await this.loadKeys();
  }

  private async loadKeys(): Promise<void> {
    const privatePem = this.config.authJwtPrivateKeyPem;
    const publicPem = this.config.authJwtPublicKeyPem;

    if (privatePem !== undefined && publicPem !== undefined) {
      this.privateKey = await importPKCS8(privatePem, 'EdDSA');
      this.publicKey = await importSPKI(publicPem, 'EdDSA');
      this.logger.log(
        'TokenSignerService loaded Ed25519 key pair from ConfigService.',
      );
      return;
    }

    if (privatePem !== undefined || publicPem !== undefined) {
      this.logger.warn(
        'AUTH_JWT_PRIVATE_KEY_PEM / AUTH_JWT_PUBLIC_KEY_PEM must be set ' +
          'together. Falling back to an ephemeral key pair.',
      );
    } else {
      this.logger.warn(
        'AUTH_JWT_PRIVATE_KEY_PEM is not set — generating an ephemeral ' +
          'Ed25519 key pair. Access tokens will be invalidated on ' +
          'process restart. Provision persistent key material before ' +
          'deploying to production.',
      );
    }

    const pair = await generateKeyPair('EdDSA', {
      crv: 'Ed25519',
      extractable: true,
    });
    this.privateKey = pair.privateKey;
    this.publicKey = pair.publicKey;
  }
}
