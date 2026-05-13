/**
 * `@SkipCsrf()` — reflection metadata marker read by {@link CsrfGuard}
 * (task 8.5).
 *
 * Design refs: §1.7 — CSRF double-submit is required on every non-GET
 * mutating route, except the handshake endpoints that issue the CSRF
 * cookie in the first place (`/auth/login`, `/auth/register`). A
 * reflection-based escape hatch keeps that carve-out explicit and
 * reviewable at the exact controller method it applies to — no
 * hard-coded path whitelist hiding in guard internals.
 *
 * Usage:
 *   ```ts
 *   @Post('login')
 *   @SkipCsrf()
 *   async login(...) { ... }
 *   ```
 *
 * The guard reads the metadata via `Reflector` and bypasses CSRF when
 * either the handler method or the enclosing controller class is
 * decorated. Applying the decorator at the class level is rare but
 * occasionally useful (public webhook controllers), which is why the
 * guard honors both scopes.
 */

import { SetMetadata, type CustomDecorator } from '@nestjs/common';

/**
 * Metadata key reflected at the handler / class. Exported so the guard
 * (and any future tooling — OpenAPI spec linting, for instance) can
 * reference the exact same string without literal drift.
 */
export const SKIP_CSRF_METADATA_KEY = 'auth:skip-csrf';

/**
 * Opt a handler (or an entire controller) out of CSRF validation.
 *
 * Requirement 1.11 + 23.3 — every non-GET / non-HEAD / non-OPTIONS
 * route must validate the double-submit CSRF token, EXCEPT routes
 * that issue the CSRF cookie as part of their response (the session
 * does not yet exist at request time, so the client cannot echo a
 * cookie it has not received yet). This decorator is the documented
 * escape hatch for exactly that case.
 */
export const SkipCsrf = (): CustomDecorator<string> =>
  SetMetadata(SKIP_CSRF_METADATA_KEY, true);
