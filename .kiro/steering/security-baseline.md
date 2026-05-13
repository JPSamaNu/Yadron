# Security Baseline

Security rules and standards for the Yadron platform. All code must comply with these constraints. OWASP Top 10 coverage is mandatory.

## Authentication

### Password Hashing — Argon2id

- Algorithm: **Argon2id** (OWASP 2023 recommended)
- Parameters:
  - `memoryCost`: ≥ 64 MiB (65536 KiB)
  - `timeCost`: ≥ 3 iterations
  - `parallelism`: ≥ 1
- Library: `argon2` (Node.js binding)
- Never store plaintext or reversibly-encrypted passwords.

### JWT — Ed25519

- Algorithm: **EdDSA** with **Ed25519** key pair
- Access token expiry: **15 minutes**
- Claims: `userId`, `accountId`, `permVersion`, `scope`
- Reject tokens signed with any other algorithm (algorithm confusion prevention)
- Key rotation: support multiple active public keys for zero-downtime rotation

### Refresh Tokens

- Format: **opaque 256-bit random** (not JWT)
- Storage: hashed in `refresh_tokens` table (never store raw)
- Expiry: **30 days**
- Rotation: on every use, mark old token as `usedAt`, issue new token in same family
- **Theft detection**: if a token already marked `used` is presented, revoke the entire family and force reauthentication
- On password reset: revoke all refresh tokens for the user

### CSRF Protection

- Method: **double-submit cookie**
- A `csrf` cookie (non-HttpOnly, SameSite=Lax) is set on login
- Every mutating request (`POST`, `PUT`, `PATCH`, `DELETE`) must include `X-CSRF-Token` header matching the cookie value
- Mismatch → reject with `AUTH_CSRF_MISMATCH` (HTTP 403)

### Cookie Configuration

All auth cookies:
- `HttpOnly`: **true** (access + refresh tokens)
- `Secure`: **true** (HTTPS only)
- `SameSite`: **Lax**
- `Path`: `/api`

## Input Validation

### Schema Validation — Zod

- Every API endpoint validates request body, query params, and path params with **zod** schemas
- Validation happens at the controller layer (NestJS pipes)
- Reject invalid input with HTTP 400 and descriptive error before reaching service layer
- Never trust client input — validate types, ranges, formats, and lengths

### SQL Injection Prevention

- **Prisma parameterized queries** are the default data access method
- Raw SQL (`$queryRaw`) must use tagged template literals — never string concatenation
- No user input may appear in SQL identifiers (table names, column names)

### XSS Prevention

- Frontend: **Vue auto-escaping** in templates (default behavior, never use `v-html` with user data)
- Backend: response `Content-Type` always set correctly; no HTML rendering of user input
- CSP headers restrict inline scripts

## HTTP Security Headers (OWASP)

Applied via `@fastify/helmet`:

| Header | Value |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `no-referrer` |
| `Content-Security-Policy` | Configurable; default restricts `script-src`, `style-src`, `frame-ancestors` |
| `X-XSS-Protection` | `0` (deprecated, CSP replaces it) |

## Rate Limiting

- Store: **Redis** (shared across pods)
- Default global bucket: 100 req/min per IP
- Stricter buckets:
  - `/auth/login`: 5 req/min per IP
  - `/auth/forgot-password`: 3 req/min per IP
  - Webhook routes: 30 req/min per source
- Exceeded → HTTP 429 with `Retry-After` header

## Data Residency & PII

- Application compute and database reside in a **Mexico-adjacent region** (Fly.io `qro` / `gdl` / `mia`)
- Only non-PII telemetry (traces, metrics) may leave the region
- Fiscal data (RFC, razón social, CFDI XML) is classified as PII and must stay in-region
- Logs must not contain raw PII — use `userId` / `accountId` references, not email/RFC values

## Audit-Worthy Actions

The following actions MUST produce an `AuditLog` entry:

- User login / logout / failed login
- Password change / reset
- MFA enable / disable
- Account creation / hierarchy move
- Role assignment / permission override change
- Rate override creation / modification / deletion
- Label purchase
- CFDI issuance / cancellation
- Balance top-up / credit limit change
- User disable / enable
- Refresh token family revocation (theft detection)

## Secrets Management

- All secrets accessed through `ConfigService` (single entry point)
- No service reads `process.env` directly (enforced by ESLint `no-direct-env`)
- Production: Fly.io secrets / AWS Secrets Manager
- Development: `.env` file (gitignored) or Doppler/1Password CLI
- Never commit secrets to version control

## Dependency Security

- Pin exact versions in `package.json` (no `^` or `~` for production deps)
- Run `pnpm audit` in CI — fail on high/critical vulnerabilities
- Prefer well-known, actively maintained packages
- Flag unusual package names that could be typosquatting
