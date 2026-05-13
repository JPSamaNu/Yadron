/**
 * `@RequirePermission(code)` — reflection metadata marker read by
 * {@link PermissionGuard} (task 9.6).
 *
 * Design refs:
 *   - §3.4 — every controller handler that operates on tenant data
 *     MUST be annotated with a permission code. The global guard
 *     reads the metadata and resolves the decision through
 *     {@link PermissionResolverService}.
 *   - §1.9 — permission codes are string literals sourced from the
 *     `PERMISSION_CATALOG`, so misspellings surface at compile time
 *     via the {@link PermissionCode} union.
 *
 * Requirement refs:
 *   - 5.7 — the guard is applied globally; every unprotected
 *     mutating handler is treated as a configuration bug.
 *   - 5.8 — the data scope resolved by the pure resolver is attached
 *     to the request so downstream repositories (task 9.7) can
 *     narrow queries consistently.
 *
 * Usage:
 *   ```ts
 *   @Post('purchase')
 *   @RequirePermission('shipment.label.purchase')
 *   async purchase(...) { ... }
 *   ```
 *
 * Applying the decorator at the controller level is legal too — the
 * guard reads both scopes (handler overrides class). That lets a
 * controller whose every route shares the same permission code
 * declare it once.
 */

import { SetMetadata, type CustomDecorator } from '@nestjs/common';

import type { PermissionCode } from '../domain/permission-catalog';

/**
 * Metadata key reflected at the handler / class. Exported so the
 * guard (and any future tooling — OpenAPI spec linting, boot-time
 * completeness checks in a later task) can reference the exact
 * string without literal drift.
 */
export const PERMISSION_METADATA_KEY = 'permissions:code';

/**
 * Require `code` for the decorated handler. The underlying
 * `SetMetadata` attaches a reflection entry the guard reads through
 * Nest's `Reflector`.
 *
 * The argument is typed as {@link PermissionCode}, not a bare string,
 * so a typo like `'shipment.lable.purchase'` is a compile error — the
 * catalogue is the type system.
 */
export const RequirePermission = (
  code: PermissionCode,
): CustomDecorator<string> => SetMetadata(PERMISSION_METADATA_KEY, code);
