/**
 * DTOs for `UserGroup` CRUD endpoints (task 16.3).
 *
 * Requirement refs: 4.6 — account-scoped groups; `(accountId, name)`
 * uniqueness. The `accountId` is supplied on create via the body so
 * admins scoped to SUBTREE can target a specific descendant; on every
 * other endpoint the id is routed through the URL.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface CreateUserGroupInput {
  accountId: string;
  name: string;
  description: string | null;
}

export const CreateUserGroupSchema = z.object({
  accountId: z
    .string({ required_error: 'accountId is required' })
    .uuid('accountId must be a UUID'),
  name: z
    .string({ required_error: 'name is required' })
    .trim()
    .min(1, 'name must not be empty')
    .max(120, 'name must be at most 120 characters'),
  description: z
    .string()
    .trim()
    .max(2000, 'description must be at most 2000 characters')
    .nullable()
    .default(null),
});

export class CreateUserGroupDto implements CreateUserGroupInput {
  @ApiProperty({ format: 'uuid' })
  accountId!: string;

  @ApiProperty({ maxLength: 120 })
  name!: string;

  @ApiProperty({ required: false, nullable: true, type: String })
  description!: string | null;

  static parse(body: unknown): CreateUserGroupInput {
    const result = CreateUserGroupSchema.safeParse(body);
    if (result.success) return result.data;
    throw toValidationError(result.error, 'Invalid create-user-group payload.');
  }
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

export interface UpdateUserGroupInput {
  name?: string | undefined;
  description?: string | null | undefined;
}

export const UpdateUserGroupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'name must not be empty')
      .max(120, 'name must be at most 120 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, 'description must be at most 2000 characters')
      .nullable()
      .optional(),
  })
  .refine(
    (patch) => patch.name !== undefined || patch.description !== undefined,
    { message: 'at least one of name / description must be supplied' },
  );

export class UpdateUserGroupDto implements UpdateUserGroupInput {
  @ApiProperty({ required: false, maxLength: 120 })
  name?: string;

  @ApiProperty({ required: false, nullable: true, type: String })
  description?: string | null;

  static parse(body: unknown): UpdateUserGroupInput {
    const result = UpdateUserGroupSchema.safeParse(body);
    if (result.success) return result.data;
    throw toValidationError(result.error, 'Invalid update-user-group payload.');
  }
}

// ---------------------------------------------------------------------------
// Membership mutation
// ---------------------------------------------------------------------------

export interface UserGroupMembershipInput {
  userId: string;
}

export const UserGroupMembershipSchema = z.object({
  userId: z
    .string({ required_error: 'userId is required' })
    .uuid('userId must be a UUID'),
});

export class UserGroupMembershipDto implements UserGroupMembershipInput {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  static parse(body: unknown): UserGroupMembershipInput {
    const result = UserGroupMembershipSchema.safeParse(body);
    if (result.success) return result.data;
    throw toValidationError(result.error, 'Invalid user-group-membership payload.');
  }
}

// ---------------------------------------------------------------------------
// Shared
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
