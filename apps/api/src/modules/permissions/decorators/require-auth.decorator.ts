/**
 * `@RequireAuth()` — authentication-only marker read by
 * {@link PermissionGuard} (task 9.9).
 *
 * Design refs:
 *   - §3.4 — the permission guard is the single gate for every
 *     authenticated HTTP handler. Most routes carry a
 *     `@RequirePermission(code)` decorator; a small set of
 *     endpoints (`/me/permissions`, future `/me/profile`) need
 *     the token check + `permVersion` freshness check but no
 *     per-action authorization — there is no meaningful code to
 *     authorize "read my own resolved permissions".
 *   - §1.9 — the guard stays the single enforcement point; adding
 *     a second marker keeps the three-layer contract (route guard,
 *     service `assert`, repository filter) intact.
 *
 * Requirement refs:
 *   - 5.6 — the guard still validates `permVersion` on every
 *     `@RequireAuth()` route so a stale JWT forces a refresh
 *     through the same `AUTH_TOKEN_INVALID` path.
 *
 * Usage:
 *
 *   ```ts
 *   @Controller('me')
 *   @RequireAuth()
 *   export class MeController { ... }
 *   ```
 *
 * The guard rule is:
 *   - `@RequirePermission(code)` present → token check + resolver
 *     decision (unchanged from task 9.6).
 *   - only `@RequireAuth()` present → token check, `permVersion`
 *     freshness check, attach `req.user` from the JWT claims.
 *     No resolver call — the handler runs if the token is valid.
 *   - neither present → bypass (public routes like `/healthz`).
 *
 * If both are present, `@RequirePermission` wins — the permission
 * check subsumes the authentication check.
 */

import { SetMetadata, type CustomDecorator } from '@nestjs/common';

/**
 * Metadata key attached to handlers (or controllers) that require
 * a valid authenticated session but no specific permission. The
 * guard reads this through Nest's `Reflector` alongside the
 * `PERMISSION_METADATA_KEY` lookup.
 */
export const REQUIRE_AUTH_METADATA_KEY = 'permissions:require-auth';

/**
 * Decorator that marks a handler or controller as
 * authentication-required. The payload is a boolean sentinel — the
 * guard only cares whether the metadata is present.
 */
export const RequireAuth = (): CustomDecorator<string> =>
  SetMetadata(REQUIRE_AUTH_METADATA_KEY, true);
