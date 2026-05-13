/**
 * `InviteUserDto` — request shape for `POST /users/invite` (task 16.1).
 *
 * Requirement refs: 4.1 (invite creates a pending Invitation + token
 * email), 4.5 (email uniqueness per tenant root).
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

/**
 * Parsed body of `POST /users/invite`.
 *
 * Optional members carry an explicit `| undefined` tail to satisfy
 * `exactOptionalPropertyTypes: true`.
 */
export interface InviteUserInput {
  accountId: string;
  email: string;
  rolesToGrant: readonly string[];
  inviterDisplayName?: string | undefined;
  accountDisplayName?: string | undefined;
}

/**
 * Zod schema for the invite payload.
 *
 * - `email` is normalized to lowercase at the service boundary; we
 *   trim here so the DTO never carries stray whitespace.
 * - `rolesToGrant` defaults to an empty array so the caller can
 *   invite a user with no roles and grant them later via the roles
 *   module.
 * - `inviterDisplayName` / `accountDisplayName` are surfaced in the
 *   email body; the service falls back to sensible defaults when
 *   they are missing.
 */
export const InviteUserSchema = z.object({
  accountId: z
    .string({ required_error: 'accountId is required' })
    .uuid('accountId must be a UUID'),
  email: z
    .string({ required_error: 'email is required' })
    .trim()
    .toLowerCase()
    .email('email must be a valid email address')
    .max(254, 'email must be at most 254 characters'),
  rolesToGrant: z
    .array(
      z
        .string()
        .trim()
        .min(1, 'role code must not be empty')
        .max(64, 'role code must be at most 64 characters'),
    )
    .max(16, 'rolesToGrant must list at most 16 codes')
    .default([]),
  inviterDisplayName: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .optional(),
  accountDisplayName: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .optional(),
});

export class InviteUserDto implements InviteUserInput {
  @ApiProperty({
    description: 'Account the invitee will belong to once accepted.',
    format: 'uuid',
  })
  accountId!: string;

  @ApiProperty({
    description: 'Email address the invitation is sent to.',
    example: 'operador@cliente.com',
  })
  email!: string;

  @ApiProperty({
    description:
      'Role codes to grant on accept (system role code or tenant role code).',
    type: [String],
    default: [],
  })
  rolesToGrant!: readonly string[];

  @ApiProperty({ required: false })
  inviterDisplayName?: string;

  @ApiProperty({ required: false })
  accountDisplayName?: string;

  static parse(body: unknown): InviteUserInput {
    const result = InviteUserSchema.safeParse(body);
    if (result.success) {
      return result.data;
    }

    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      const bucket = fieldErrors[key] ?? [];
      bucket.push(issue.message);
      fieldErrors[key] = bucket;
    }
    throw new ValidationError('Invalid invite-user payload.', {
      fieldErrors,
    });
  }
}
