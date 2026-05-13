# Skill: Onboarding and Auth Flows

## When to activate
- Working on registration, login, MFA, password reset
- Modifying cookie/CSRF configuration
- Debugging token refresh or session issues
- Implementing the frontend onboarding stepper

## Key files
- `apps/api/src/modules/auth/` — full auth module
- `apps/api/src/modules/auth/services/hasher.service.ts` — Argon2id
- `apps/api/src/modules/auth/services/jwt-signer.service.ts` — Ed25519
- `apps/api/src/modules/auth/services/refresh-token.service.ts` — rotation + theft detection
- `apps/api/src/modules/auth/guards/csrf.guard.ts` — double-submit cookie
- `apps/web/src/stores/auth.store.ts` — frontend session state
- `apps/web/src/views/LoginView.vue`, `RegisterView.vue`

## Registration flow
1. `POST /auth/register` — validate input, hash password (Argon2id), create User + Account
2. Send verification email with single-use token (24h expiry)
3. `GET /auth/verify-email?token=...` — mark email verified
4. User can now login

## Login flow
1. `POST /auth/login` — verify credentials, check MFA
2. If MFA enabled: return `{ status: 'mfa_required' }`, wait for TOTP
3. On success: set HttpOnly cookies (access 15min, refresh 30d, csrf non-HttpOnly)
4. Frontend stores `userId`, `accountId`, sets `isAuthenticated = true`

## Token refresh
1. Access token expires (15 min) → 401 response
2. Frontend interceptor calls `POST /auth/refresh` with refresh cookie
3. Server rotates refresh token (marks old as used, issues new)
4. New access + refresh cookies set
5. Original request retried

## Theft detection
- If a refresh token marked `used` is presented again → entire family revoked
- All sessions for the user invalidated
- User must re-authenticate

## CSRF protection
- Cookie: `yadron_csrf` (non-HttpOnly, SameSite=Lax)
- Every mutating request must include `X-CSRF-Token` header matching cookie
- Login/register skip CSRF (cookie doesn't exist yet)

## Frontend onboarding stepper (task 25.1)
1. Company info (razón social, RFC)
2. Admin user details
3. Billing preferences (prepaid/credit)
4. Address book seed
5. Confirmation + first quote CTA
