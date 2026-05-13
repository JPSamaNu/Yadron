# `src/modules/auth`

Authentication module for the Yadron backend. Tasks 8.1–8.8
implement every credential surface the API needs before Phase 1:
Argon2id password hashing, Ed25519 access tokens, rotating refresh
tokens with family-invalidation on replay, cookie-based sessions,
CSRF double-submit, registration with email verification, password
reset, and a TOTP scaffold ready for Phase 2 enrollment.

Mexican-Spanish is the product language; audit codes surfaced by this
module in English because audit reads are language-agnostic
(e.g. `auth.register`, `auth.email.verified`,
`auth.password.reset.completed`). User-facing strings land on the
frontend locale pack.

See [`CONTRACT.md`](./CONTRACT.md) for the frozen public surface;
this document focuses on developer workflow.

## File layout

| Path | Role |
| --- | --- |
| `auth.module.ts` | NestJS module wiring. |
| `index.ts` | Public barrel — every external import routes here. |
| `CONTRACT.md` | Public contract (exports, errors, endpoints). |
| `README.md` | This file. |
| `controllers/auth.controller.ts` | HTTP surface (login, refresh, logout, register, verify-email, forgot-password, reset-password). |
| `dto/login.dto.ts` | `POST /auth/login` body (zod + Swagger). |
| `dto/register.dto.ts` | `POST /auth/register` body. |
| `dto/forgot-password.dto.ts` | `POST /auth/forgot-password` body. |
| `dto/reset-password.dto.ts` | `POST /auth/reset-password` body. |
| `guards/csrf.guard.ts` | Global double-submit CSRF guard. |
| `guards/skip-csrf.decorator.ts` | `@SkipCsrf()` metadata for handshake routes. |
| `repositories/user.repository.ts` | Narrow reads over `user`. |
| `repositories/refresh-token.repository.ts` | `refresh_token` reads/writes + hash helper. |
| `services/password-hasher.service.ts` | Argon2id wrapper. |
| `services/token-signer.service.ts` | Ed25519 access-token signer/verifier. |
| `services/refresh-token.service.ts` | Rotation + family revocation policy. |
| `services/login.service.ts` | Credential check + MFA branch. |
| `services/totp.service.ts` | RFC 6238 TOTP helper (Phase 2 enrollment deferred). |
| `services/registration.service.ts` | Create account + user + verify mail. |
| `services/email-verification.service.ts` | Consume verify token + grant owner role. |
| `services/email-verification-token.store.ts` | **P0 stub** — in-memory verify token store. |
| `services/password-reset.service.ts` | Request + confirm password reset. |
| `services/password-reset-token.store.ts` | **P0 stub** — in-memory reset token store. |
| `services/auth-cookie.service.ts` | Centralized cookie attributes. |
| `tests/*.spec.ts` | Vitest unit coverage (~160 tests across the module). |

## Environment

| Var | Default | Role |
| --- | --- | --- |
| `AUTH_ARGON_MEMORY_KIB` | `65536` | Argon2id memory cost (KiB). |
| `AUTH_ARGON_TIME_COST` | `3` | Argon2id iterations. |
| `AUTH_ARGON_PARALLELISM` | `1` | Argon2id lane count. |
| `AUTH_JWT_ISSUER` | `yadron-api` | JWT `iss` claim. |
| `AUTH_JWT_AUDIENCE` | `yadron-web` | JWT `aud` claim. |
| `AUTH_JWT_ACCESS_TTL_SECONDS` | `900` | Access-cookie TTL (also CSRF-cookie TTL). |
| `AUTH_JWT_PRIVATE_KEY_PEM` | — | PKCS#8 Ed25519 private key (pairs with public). |
| `AUTH_JWT_PUBLIC_KEY_PEM` | — | SPKI Ed25519 public key (pairs with private). |
| `AUTH_REFRESH_TTL_DAYS` | `30` | Refresh-token absolute expiry. |
| `AUTH_VERIFICATION_TOKEN_TTL_HOURS` | `24` | Email-verification token TTL. |
| `AUTH_PASSWORD_RESET_TOKEN_TTL_MINUTES` | `60` | Password-reset token TTL. |
| `WEB_APP_BASE_URL` | `http://localhost:5173` | Used to build absolute verify + reset URLs. |

When `AUTH_JWT_*_KEY_PEM` is unset, `TokenSignerService` mints an
ephemeral key pair at boot and logs a warning. Every access token is
invalidated on restart — fine for dev, deliberately loud in
production logs.

## Usage

### Register + verify a new tenant

```ts
// 1. POST /auth/register
await fetch('/api/v1/auth/register', {
  method: 'POST',
  body: JSON.stringify({
    email: 'owner@example.mx',
    password: 'correct horse battery staple',
    displayName: 'Logística Norte',
    countryCode: 'MX',
  }),
});
// → 200 { ok: true, userId }  (mail sent to `owner@example.mx`)

// 2. User clicks the verification URL in the email:
//    https://app.yadron.dev/verify-email?token=...
//    Frontend forwards the token to:
await fetch('/api/v1/auth/verify-email', {
  method: 'POST',
  body: JSON.stringify({ token }),
});
// → 200 { ok: true }  (user.verifiedAt = now; owner role granted)
```

### Login — no MFA

```ts
await fetch('/api/v1/auth/login', {
  method: 'POST',
  credentials: 'include',
  body: JSON.stringify({ email, password }),
});
// → 200 { ok: true, user: { userId, accountId } }
// Set-Cookie: yadron_access (HttpOnly), yadron_refresh (HttpOnly), yadron_csrf
```

### Login — with MFA enrolled

```ts
// First attempt, no TOTP code:
// → 401 { code: 'AUTH_MFA_REQUIRED' }
// Frontend prompts for the 6-digit code and retries:
await fetch('/api/v1/auth/login', {
  method: 'POST',
  credentials: 'include',
  body: JSON.stringify({ email, password, totpToken: '123456' }),
});
```

### Refresh cycle

```ts
// 15 minutes pass; the SPA's background refresh kicks in:
await fetch('/api/v1/auth/refresh', {
  method: 'POST',
  credentials: 'include',
  headers: { 'X-CSRF-Token': readCookie('yadron_csrf') },
});
// → 200 { ok: true }
// Set-Cookie: fresh yadron_access, rotated yadron_refresh, rotated yadron_csrf
```

### Logout

```ts
await fetch('/api/v1/auth/logout', {
  method: 'POST',
  credentials: 'include',
  headers: { 'X-CSRF-Token': readCookie('yadron_csrf') },
});
// → 200 { ok: true }  (family revoked; cookies cleared)
```

### Password reset

```ts
// 1. User clicks "Forgot password?":
await fetch('/api/v1/auth/forgot-password', {
  method: 'POST',
  body: JSON.stringify({ email }),
});
// → 200 { ok: true }  (mail sent if the email exists — silent otherwise)

// 2. User clicks the reset URL in the email:
//    https://app.yadron.dev/reset-password?token=...
await fetch('/api/v1/auth/reset-password', {
  method: 'POST',
  body: JSON.stringify({ token, newPassword: 'new-strong-password' }),
});
// → 200 { ok: true }  (every refresh token for the user is revoked)
```

### MFA enrollment (stub path, Phase 2)

```ts
// Pseudo-code — the controller endpoint ships in Phase 2.
const { secret, otpauthUri } = totpService.generateSecret(user.email);
// UI renders otpauthUri as a QR code; user scans + confirms the first
// 6-digit code. On confirmation:
await prisma.user.update({
  where: { id: user.id },
  data: { mfaSecret: secret, mfaEnabledAt: new Date() },
});
```

## Token lifecycle

```
 ┌──────────────────────────────────────────────────────────────────┐
 │                         /auth/login success                      │
 │                                                                  │
 │   ┌─ yadron_access (Ed25519 JWT, 15 min, Path=/api) ─────────┐   │
 │   │                                                           │   │
 │   ├─ yadron_refresh (256-bit random, 30 days, Path=/api/v1/auth)│
 │   │                                                           │   │
 │   └─ yadron_csrf  (32-byte base64url, 15 min, readable)  ─────┘   │
 │                                                                  │
 │                     every 15 min / on 401 ↓                      │
 │                                                                  │
 │                        /auth/refresh                             │
 │       old refresh.usedAt = now(), old csrf dropped               │
 │       NEW access + NEW refresh + NEW csrf  (same family)         │
 │                                                                  │
 │                           replay ↓                               │
 │                                                                  │
 │   /auth/refresh with an already-used token →                      │
 │      AUTH_REFRESH_THEFT_DETECTED  (revoke WHOLE family)          │
 │                                                                  │
 │                       /auth/logout ↓                              │
 │                                                                  │
 │              revokeFamily + clear all three cookies              │
 └──────────────────────────────────────────────────────────────────┘
```

## Cookie attributes (matches `CONTRACT.md`)

| Cookie | `HttpOnly` | `Secure` | `SameSite` | `Path` | TTL source |
| --- | --- | --- | --- | --- | --- |
| `yadron_access` | ✅ | non-dev | `Lax` | `/api` | `AUTH_JWT_ACCESS_TTL_SECONDS` |
| `yadron_refresh` | ✅ | non-dev | `Lax` | `/api/v1/auth` | `AUTH_REFRESH_TTL_DAYS` |
| `yadron_csrf` | ❌ | non-dev | `Lax` | `/api` | `AUTH_JWT_ACCESS_TTL_SECONDS` |

`Secure` flips on everywhere except `NODE_ENV=development` (which
typically runs HTTP on `localhost`; browsers drop `Secure` cookies
there).

## Domain vocabulary

Audit codes emitted by this module:

* `auth.register`, `auth.register.retry` — registration flow.
* `auth.email.verified` — email verification succeeded.
* `auth.password.reset.requested` — silent on unknown email (no audit
  row emitted for those calls to preserve enumeration resistance).
* `auth.password.reset.completed` — successful reset; every refresh
  token revoked.
* Future (Phase 2): `auth.mfa.enrolled`, `auth.mfa.disabled`,
  `auth.login.denied` with a reason sub-code.

Product copy (UI strings) uses Mexican Spanish: "sub-usuario"
(sub-user under a tenant root), "guía" (shipping label), "paquetería"
(carrier). This module does not emit UI copy; consult
`apps/web/src/locales/es-MX.json` for the translation layer.
