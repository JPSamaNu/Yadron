# `src/modules/auth` — public contract

This is the canonical contract every consumer of the auth module codes
against. Anything not listed here is internal and may change without
notice.

Tasks 8.1–8.8 are complete; this document reflects the P0-frozen
surface. Tasks 8.6 (registration) and 8.7 (password reset) currently
use in-memory token stores — marked **provisional** below — that will
be swapped for DB-backed implementations in a follow-up migration
without changing the service API.

## Module purpose

Authentication stack for the Yadron backend: Argon2id password
hashing, Ed25519 access tokens, rotating refresh tokens with family
invalidation, cookie-based session delivery, CSRF double-submit,
account registration + email verification, password reset, and a TOTP
scaffold ready for Phase 2 enrollment UI.

Design refs: §1.7 (auth architecture), §4.2 (module layout).
Requirements: 1.1–1.11, 4.3, 23.4, 23.5.

## Exports

Imported through the module's public barrel
(`import { ... } from '@/modules/auth'` — never from nested `services/`
or `repositories/` paths; the `boundaries/no-private` ESLint rule
enforces this).

| Export | Kind | Stability |
| --- | --- | --- |
| `AuthModule` | NestJS module | stable |
| `AuthController` | controller | stable |
| `PasswordHasherService` | service | stable |
| `TokenSignerService` | service | stable |
| `RefreshTokenService` | service | stable |
| `LoginService` | service | stable |
| `TotpService` | service | stable (enrollment UI deferred) |
| `RegistrationService` | service | stable (store: provisional) |
| `EmailVerificationService` | service | stable (store: provisional) |
| `PasswordResetService` | service | stable (store: provisional) |
| `EmailVerificationTokenStore` | service | provisional (P0 stub, in-memory) |
| `PasswordResetTokenStore` | service | provisional (P0 stub, in-memory) |
| `AuthCookieService` | service | stable |
| `CsrfGuard` | NestJS guard | stable |
| `UserRepository` | repository | stable |
| `LoginDto`, `LoginSchema`, `LoginInput` | DTO | stable |
| `RegisterDto`, `RegisterSchema`, `RegisterInput` | DTO | stable |
| `ForgotPasswordDto`, `ForgotPasswordSchema` | DTO | stable |
| `ResetPasswordDto`, `ResetPasswordSchema` | DTO | stable |
| `SkipCsrf`, `SKIP_CSRF_METADATA_KEY` | decorator + key | stable |
| `ACCESS_COOKIE_NAME`, `REFRESH_COOKIE_NAME`, `CSRF_COOKIE_NAME` | constants | stable |
| `ACCESS_COOKIE_PATH`, `REFRESH_COOKIE_PATH`, `CSRF_COOKIE_PATH` | constants | stable |
| `CSRF_HEADER_NAME` | constant | stable |
| Error classes (see below) | `DomainError` subclasses | stable |
| `AccessTokenPayload`, `IssuedRefreshToken`, `AuthenticatedPrincipal` | types | stable |
| `GeneratedTotpSecret` | type | stable |
| `AuthCookieOptions`, `CsrfCookieOptions` | types | stable |
| `RegistrationResult`, `EmailVerificationResult` | types | stable |
| `hashEmailVerificationToken`, `mintEmailVerificationToken` | helpers | stable |

## Services

### `PasswordHasherService`

```ts
hash(password: string): Promise<string>
verify(hash: string, password: string): Promise<boolean>
```

* Algorithm: Argon2id only (requirement 23.4). Parameters sourced from
  `ConfigService` on every call so key rotation is a config change.
* `hash()` / `verify()` reject empty or non-string passwords with
  `TypeError`.
* `verify()` returns `false` — never throws — on malformed digests or
  wrong passwords.

### `TokenSignerService`

```ts
signAccessToken(input: AccessTokenPayload): Promise<string>
verifyAccessToken(token: string): Promise<AccessTokenPayload>
```

* Algorithm lock-down: `EdDSA` (Ed25519) only. HS*, RS*, `alg: none` all
  rejected.
* Claims: `iss`, `aud`, `sub` (userId), `exp`, `iat`, `jti`, plus custom
  `accountId`, `permVersion`, `scope?`.
* Throws `AuthTokenInvalidError` on expiry / tamper / wrong alg /
  unknown issuer or audience / missing claim.
* Key material from `AUTH_JWT_PRIVATE_KEY_PEM` + `AUTH_JWT_PUBLIC_KEY_PEM`
  (PKCS#8 + SPKI). When unset, an ephemeral pair is generated at boot
  with a loud warning (dev-only).

### `RefreshTokenService`

```ts
issue(input: { userId: string; familyId?: string }, tx?): Promise<IssuedRefreshToken>
rotate(presentedToken: string): Promise<IssuedRefreshToken>
revokeFamily(familyId: string, tx?): Promise<number>
revokeAllForUser(userId: string, tx?): Promise<number>
revokeByPresentedToken(presentedToken: string): Promise<number>
```

* 256-bit `crypto.randomBytes` tokens, stored hashed (SHA-256 hex).
* Rotation on every `rotate`. Replay of a used token revokes the whole
  family (`AuthRefreshTheftDetectedError`).
* TTL sourced from `AUTH_REFRESH_TTL_DAYS` (default 30).

### `LoginService`

```ts
authenticate(input: { email; password; totpToken? }): Promise<AuthenticatedPrincipal>
```

* Single error code for every negative path (`AUTH_INVALID_CREDENTIALS`)
  to resist enumeration. Argon2 verify runs even on the unknown-email
  branch via a dummy digest.
* MFA branch: if `user.mfaEnabledAt && user.mfaSecret`, missing
  `totpToken` throws `AuthMfaRequiredError`; wrong token collapses to
  `AuthInvalidCredentialsError`.

### `TotpService`

```ts
generateSecret(accountLabel: string): GeneratedTotpSecret
verify(secret: string, token: string, window?: number): boolean
```

* RFC 6238 (TOTP) over SHA-1, 6 digits, 30-second period, ±1 window.
* `verify()` returns `false` — never throws — on malformed input.
* Enrollment UI deferred to Phase 2.

### `RegistrationService` (provisional store)

```ts
register(input: { email; password; displayName; countryCode }): Promise<RegistrationResult>
```

* Creates tenant-root Account (ltree path = account id with `-` → `_`)
  + User with `verifiedAt = null` + verification token + mail send.
* Idempotent retry on unverified user:
  * Reuses a token issued within the last 60 seconds (no second mail).
  * Past the window, mints a fresh token and re-sends.
* `AuthEmailAlreadyRegisteredError` (409) when the email belongs to a
  verified user.
* All writes land in a single Prisma transaction; mailer failure rolls
  back.

### `EmailVerificationService` (provisional store)

```ts
verify(token: string): Promise<EmailVerificationResult>
```

* Consumes the single-use token (throws `AuthEmailVerificationInvalidError`
  on unknown / expired / already-used / missing owner role).
* Marks `user.verifiedAt = now` and grants the system `owner` role.
* Audit: `auth.email.verified`.

### `PasswordResetService` (provisional store)

```ts
requestReset(input: { email }): Promise<{ ok: true }>
confirmReset(input: { token; newPassword }): Promise<{ ok: true }>
```

* `requestReset` silently returns `{ ok: true }` on unknown email
  (enumeration resistance). On known email, issues a 60-minute
  single-use token and sends the `auth.reset` mail.
* `confirmReset` consumes the token, hashes the new password, updates
  `passwordHash` + `permVersion`, revokes every refresh token the user
  owns, audits `auth.password.reset.completed`.

### `AuthCookieService`

```ts
setAccessCookie(reply, token)
setRefreshCookie(reply, token)
setCsrfCookie(reply, token?): string  // returns the generated or echoed token
clearAuthCookies(reply)
accessCookieOptions(): AuthCookieOptions
refreshCookieOptions(): AuthCookieOptions
csrfCookieOptions(): CsrfCookieOptions
```

* Every cookie: `SameSite=Lax`, `signed=false`.
* `Secure` is on in every environment except `development`.
* CSRF cookie is intentionally NOT `HttpOnly` — the SPA reads it and
  echoes via the `X-CSRF-Token` header.

### `CsrfGuard`

Globally bound via `APP_GUARD`. Safe methods (GET / HEAD / OPTIONS)
pass through. Every other method requires a matching `csrf` cookie +
`X-CSRF-Token` header (constant-time compared). Use `@SkipCsrf()` on
the controller method (or class) to opt out — applied today on
`POST /auth/login`, `POST /auth/register`, `POST /auth/verify-email`,
`POST /auth/forgot-password`, and `POST /auth/reset-password`, all of
which issue or consume CSRF-free handshakes.

## Controller endpoints (under `/api/v1`)

| Method | Path | CSRF | Auth | Description |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | skipped | public | Create root account + send verification mail. |
| POST | `/auth/verify-email` | skipped | public | Consume verification token; grant owner role. |
| POST | `/auth/login` | skipped | public | Authenticate; issue access + refresh + CSRF cookies. |
| POST | `/auth/refresh` | required | cookie | Rotate refresh + re-mint access + CSRF. |
| POST | `/auth/logout` | required | cookie | Revoke family + clear cookies. |
| POST | `/auth/forgot-password` | skipped | public | Request reset mail (silent on unknown email). |
| POST | `/auth/reset-password` | skipped | public | Consume reset token; revoke all refresh. |

## Error classes

Each extends `DomainError`. `code` narrows to the documented
`ErrorCode` literal.

| Class | `code` | `httpStatus` | Thrown when |
| --- | --- | --- | --- |
| `AuthInvalidCredentialsError` | `AUTH_INVALID_CREDENTIALS` | 401 | Wrong email/password/MFA; never distinguishes. |
| `AuthUserDisabledError` | `AUTH_USER_DISABLED` | 401 | Reserved for future admin-facing flows. |
| `AuthMfaRequiredError` | `AUTH_MFA_REQUIRED` | 401 | MFA-enrolled user presented no TOTP code. |
| `AuthTokenInvalidError` | `AUTH_TOKEN_INVALID` | 401 | Access JWT expired / tampered / wrong alg. |
| `AuthRefreshRevokedError` | `AUTH_REFRESH_REVOKED` | 401 | Unknown / expired / revoked refresh token. |
| `AuthRefreshTheftDetectedError` | `AUTH_REFRESH_THEFT_DETECTED` | 401 | Replay of used token — family revoked. |
| `AuthEmailAlreadyRegisteredError` | `AUTH_EMAIL_ALREADY_REGISTERED` | 409 | Verified user already owns the email. |
| `AuthEmailVerificationInvalidError` | `AUTH_EMAIL_VERIFICATION_INVALID` | 400 | Verify token unknown / expired / consumed. |
| `AuthPasswordResetInvalidError` | `AUTH_PASSWORD_RESET_INVALID` | 400 | Reset token unknown / expired / consumed. |
| `AuthCsrfMismatchError` | `AUTH_CSRF_MISMATCH` | 403 | Missing / mismatched CSRF header vs cookie. |

## Cookie attributes

| Cookie | Name | `HttpOnly` | `Secure` | `SameSite` | `Path` | `Max-Age` source |
| --- | --- | --- | --- | --- | --- | --- |
| Access | `yadron_access` | ✅ | non-dev only | `Lax` | `/api` | `AUTH_JWT_ACCESS_TTL_SECONDS` |
| Refresh | `yadron_refresh` | ✅ | non-dev only | `Lax` | `/api/v1/auth` | `AUTH_REFRESH_TTL_DAYS × 86400` |
| CSRF | `yadron_csrf` | ❌ (SPA reads) | non-dev only | `Lax` | `/api` | `AUTH_JWT_ACCESS_TTL_SECONDS` |

## CSRF double-submit

Every mutating request on a session-bearing route MUST carry both:

1. The `yadron_csrf` cookie (set by `login` + `refresh`).
2. An `X-CSRF-Token` header whose value matches byte-for-byte.

Failure → `AuthCsrfMismatchError` (HTTP 403,
`code: AUTH_CSRF_MISMATCH`).

Opt out with `@SkipCsrf()`:

```ts
@Post('public-webhook')
@SkipCsrf()
async handleWebhook(...) { ... }
```

## MFA scaffold

TOTP secrets are stored on `user.mfaSecret` (base32) + `user.mfaEnabledAt`.
The login path already branches on both fields being non-null; today
no controller lets users enroll. The enrollment UI + `POST /auth/mfa/enroll` +
`POST /auth/mfa/confirm` endpoints ship in Phase 2.

## Open items / non-goals

* **In-memory token stores** — `EmailVerificationTokenStore` and
  `PasswordResetTokenStore` are P0 stubs. A follow-up migration adds
  `email_verification_token` and `password_reset_token` tables and
  swaps the providers; the service APIs stay the same.
* **Rate limiting & account lockout** — Phase 3 adds per-IP / per-user
  throttling on login, password-reset, and registration endpoints.
* **Envelope encryption for `mfa_secret`** — Phase 2 adds column-level
  encryption alongside the enrollment UI.

## Stability guarantee

Additive changes (new optional fields, new providers, new error
subclasses) are backward compatible. Changes to error codes, endpoint
paths, cookie attributes, or existing method signatures require a
coordinated rollout across the API, the SPA, and any downstream
integrations.
