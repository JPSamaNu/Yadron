/**
 * DTOs for the role CRUD endpoints (task 22.1).
 *
 * Requirement refs:
 *   - 5.1 / 5.2 — roles carry `code` + `label`; tenant roles are
 *     scoped to an `accountId` and system roles have `accountId = null`.
 *   - 20.1 — admin UI creates / edits roles through these DTOs.
 *
 * Zod-backed parsing mirrors the pattern the users module
 * established (see `user-group.dto.ts`) — `ValidationError` surfaces
 * structured `fieldErrors` so the admin UI can highlight the
 * offending fields.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

// ---------------------------------------------------------------------------
// Shared schema fragments
// ---------------------------------------------------------------------------

/**
 * Role codes are flat dotted strings the admin UI references by
 * name. We keep them liberal (letters, numbers, `_`, `-`, `.`) so
 * tenants can mirror their org naming scheme but cap the length
 * so a malicious client cannot inflate the column.
 */
const RoleCodeSchema = z
  .string({ required_error: 'code is required' })
  .trim()
  .min(1, 'code must not be empty')
  .max(64, 'code must be at most 64 characters')
  .regex(
    /^[a-z][a-z0-9_.-]*$/,
    'code must start with a lowercase letter and contain only lowercase alphanumerics, "_", "-", or "."',
  );

const RoleLabelSchema = z
  .string({ required_error: 'label is required' })
  .trim()
  .min(1, 'label must not be empty')
  .max(120, 'label must be at most 120 characters');

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface CreateRoleInput {
  accountId: string | null;
  code: string;
  label: string;
}

export const CreateRoleSchema = z.object({
  accountId: z
    .string()
    .uuid('accountId must be a UUID')
    .nullable()
    .default(null),
  code: RoleCodeSchema,
  label: RoleLabelSchema,
});

export class CreateRoleDto implements CreateRoleInput {
  @ApiProperty({
    description:
      'Owning account. `null` creates a system-scoped role — only callable by platform operators.',
    format: 'uuid',
    nullable: true,
  })
  accountId!: string | null;

  @ApiProperty({
    description: 'Machine-readable dotted code (e.g. `ops_manager`).',
    maxLength: 64,
  })
  code!: string;

  @ApiProperty({
    description: 'Human-readable label shown in the admin UI.',
    maxLength: 120,
  })
  label!: string;

  static parse(body: unknown): CreateRoleInput {
    const result = CreateRoleSchema.safeParse(body);
    if (result.success) return result.data;
    throw toValidationError(result.error, 'Invalid create-role payload.');
  }
}

// ---------------------------------------------------------------------------
// Update (PATCH)
// ---------------------------------------------------------------------------

export interface UpdateRoleInput {
  code?: string | undefined;
  label?: string | undefined;
}

export const UpdateRoleSchema = z
  .object({
    code: RoleCodeSchema.optional(),
    label: RoleLabelSchema.optional(),
  })
  .refine((patch) => patch.code !== undefined || patch.label !== undefined, {
    message: 'at least one of code / label must be supplied',
  });

export class UpdateRoleDto implements UpdateRoleInput {
  @ApiProperty({ required: false, maxLength: 64 })
  code?: string;

  @ApiProperty({ required: false, maxLength: 120 })
  label?: string;

  static parse(body: unknown): UpdateRoleInput {
    const result = UpdateRoleSchema.safeParse(body);
    if (result.success) return result.data;
    throw toValidationError(result.error, 'Invalid update-role payload.');
  }
}

// ---------------------------------------------------------------------------
// Role permissions (PUT /admin/roles/:id/permissions)
// ---------------------------------------------------------------------------

/**
 * Grant rows the admin UI submits to set the role's permission
 * set. `permissionCode` is a free-form string here — the service
 * validates membership against the canonical catalog so the
 * 400 + `details.unknownCodes` surface carries every offender at
 * once (requirement 20.1).
 */
export interface SetRolePermissionsInput {
  permissions: readonly { permissionCode: string; dataScope: string | null }[];
}

const DataScopeEnumSchema = z.enum(['OWN', 'ACCOUNT', 'SUBTREE', 'GLOBAL']);

const RolePermissionEntrySchema = z.object({
  permissionCode: z
    .string({ required_error: 'permissionCode is required' })
    .trim()
    .min(1, 'permissionCode must not be empty')
    .max(128, 'permissionCode must be at most 128 characters'),
  dataScope: DataScopeEnumSchema.nullable().default(null),
});

export const SetRolePermissionsSchema = z.object({
  permissions: z
    .array(RolePermissionEntrySchema)
    .max(256, 'permissions must list at most 256 entries'),
});

export class SetRolePermissionsDto implements SetRolePermissionsInput {
  @ApiProperty({
    description:
      'Full permission set to apply to the role. The call is idempotent — the service computes the add/remove diff against the existing rows.',
    type: 'array',
    items: {
      type: 'object',
      properties: {
        permissionCode: { type: 'string' },
        dataScope: {
          type: 'string',
          nullable: true,
          enum: ['OWN', 'ACCOUNT', 'SUBTREE', 'GLOBAL'],
        },
      },
    },
  })
  permissions!: readonly {
    permissionCode: string;
    dataScope: string | null;
  }[];

  static parse(body: unknown): SetRolePermissionsInput {
    const result = SetRolePermissionsSchema.safeParse(body);
    if (result.success) return result.data;
    throw toValidationError(
      result.error,
      'Invalid set-role-permissions payload.',
    );
  }
}

// ---------------------------------------------------------------------------
// Shared helper
// ---------------------------------------------------------------------------

function toValidationError(
  error: z.ZodError,
  message: string,
): ValidationError {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
    const bucket = fieldErrors[key] ?? [];
    bucket.push(issue.message);
    fieldErrors[key] = bucket;
  }
  return new ValidationError(message, { fieldErrors });
}
