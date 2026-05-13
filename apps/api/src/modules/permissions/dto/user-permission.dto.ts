/**
 * DTOs for per-user permission override endpoints (task 22.4).
 *
 * Requirement refs:
 *   - 5.3.2 / 5.3.3 — per-user overrides carry an explicit effect
 *     (`ALLOW` / `DENY`), an optional data scope narrowing, and
 *     an optional expiry timestamp.
 *   - 20.2 / 20.4 — editing a dangerous permission override goes
 *     through a confirmation gate (handled by the permission
 *     catalog's `isDangerous` flag); the request body itself
 *     carries no confirmation flag — authorisation is enforced
 *     by `@RequirePermission('permission.override.edit')`.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

export interface UpsertUserPermissionInput {
  effect: 'ALLOW' | 'DENY';
  dataScope: 'OWN' | 'ACCOUNT' | 'SUBTREE' | 'GLOBAL' | null;
  expiresAt: Date | null;
}

/**
 * `CreateUserPermissionInput` — shape of the `POST /admin/users/:id/permissions`
 * body. Carries the permission code alongside the override fields so the
 * admin UI can submit a new override in a single request without a PUT.
 * The service validates the code against the canonical catalog.
 */
export interface CreateUserPermissionInput extends UpsertUserPermissionInput {
  permissionCode: string;
}

/**
 * `expiresAt` comes across the wire as an ISO-8601 string or
 * `null`. Zod coerces to `Date`; the service layer rejects an
 * already-past expiry (see `UserPermissionExpiryInvalidError`).
 */
export const UpsertUserPermissionSchema = z.object({
  effect: z.enum(['ALLOW', 'DENY'], {
    required_error: 'effect is required',
  }),
  dataScope: z
    .enum(['OWN', 'ACCOUNT', 'SUBTREE', 'GLOBAL'])
    .nullable()
    .default(null),
  expiresAt: z
    .string()
    .datetime({
      offset: true,
      message: 'expiresAt must be an ISO-8601 datetime string',
    })
    .transform((iso) => new Date(iso))
    .nullable()
    .default(null),
});

export class UpsertUserPermissionDto implements UpsertUserPermissionInput {
  @ApiProperty({ enum: ['ALLOW', 'DENY'] })
  effect!: 'ALLOW' | 'DENY';

  @ApiProperty({
    required: false,
    nullable: true,
    enum: ['OWN', 'ACCOUNT', 'SUBTREE', 'GLOBAL'],
    description:
      'Optional data scope narrowing; `null` means the resolver uses the catalog default for the permission.',
  })
  dataScope!: 'OWN' | 'ACCOUNT' | 'SUBTREE' | 'GLOBAL' | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'Optional override expiry. `null` means the override never expires. A timestamp in the past is rejected with `USER_PERMISSION_EXPIRY_INVALID`.',
  })
  expiresAt!: Date | null;

  static parse(body: unknown): UpsertUserPermissionInput {
    const result = UpsertUserPermissionSchema.safeParse(body);
    if (result.success) return result.data;

    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      const bucket = fieldErrors[key] ?? [];
      bucket.push(issue.message);
      fieldErrors[key] = bucket;
    }
    throw new ValidationError('Invalid upsert-user-permission payload.', {
      fieldErrors,
    });
  }
}

// ---------------------------------------------------------------------------
// Create (POST /admin/users/:id/permissions — code in the body)
// ---------------------------------------------------------------------------

/**
 * `permissionCode` mirrors the shape enforced by the `PERMISSION_CATALOG`
 * entries: `<module>.<resource>.<action>` — flat dotted strings, lowercase,
 * capped at 128 characters. The service layer cross-checks catalog
 * membership and surfaces `PERMISSION_CODE_UNKNOWN` (HTTP 400) when the
 * code is not registered, with `details.unknownCodes` naming the offender.
 */
const PermissionCodeSchema = z
  .string({ required_error: 'permissionCode is required' })
  .trim()
  .min(1, 'permissionCode must not be empty')
  .max(128, 'permissionCode must be at most 128 characters');

export const CreateUserPermissionSchema = UpsertUserPermissionSchema.extend({
  permissionCode: PermissionCodeSchema,
});

export class CreateUserPermissionDto implements CreateUserPermissionInput {
  @ApiProperty({
    description:
      'Permission catalog code (e.g. `shipment.label.purchase`). Rejected with HTTP 400 when not in the catalog.',
    maxLength: 128,
  })
  permissionCode!: string;

  @ApiProperty({ enum: ['ALLOW', 'DENY'] })
  effect!: 'ALLOW' | 'DENY';

  @ApiProperty({
    required: false,
    nullable: true,
    enum: ['OWN', 'ACCOUNT', 'SUBTREE', 'GLOBAL'],
    description:
      'Optional data scope narrowing; `null` falls back to the catalog default for the permission.',
  })
  dataScope!: 'OWN' | 'ACCOUNT' | 'SUBTREE' | 'GLOBAL' | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'Optional override expiry. `null` means the override never expires. A timestamp in the past is rejected with `USER_PERMISSION_EXPIRY_INVALID`.',
  })
  expiresAt!: Date | null;

  static parse(body: unknown): CreateUserPermissionInput {
    const result = CreateUserPermissionSchema.safeParse(body);
    if (result.success) return result.data;

    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      const bucket = fieldErrors[key] ?? [];
      bucket.push(issue.message);
      fieldErrors[key] = bucket;
    }
    throw new ValidationError('Invalid create-user-permission payload.', {
      fieldErrors,
    });
  }
}
