/**
 * DTOs for the user-role assignment endpoints (task 22.3).
 *
 * Requirement refs:
 *   - 5.6 — user-role assignments bump the target's `permVersion`
 *     so cached permission decisions invalidate on the next read.
 *   - 20.1 — admin UI grants / revokes roles by id.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

export interface AssignUserRoleInput {
  roleId: string;
}

export const AssignUserRoleSchema = z.object({
  roleId: z
    .string({ required_error: 'roleId is required' })
    .uuid('roleId must be a UUID'),
});

export class AssignUserRoleDto implements AssignUserRoleInput {
  @ApiProperty({ format: 'uuid' })
  roleId!: string;

  static parse(body: unknown): AssignUserRoleInput {
    const result = AssignUserRoleSchema.safeParse(body);
    if (result.success) return result.data;

    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      const bucket = fieldErrors[key] ?? [];
      bucket.push(issue.message);
      fieldErrors[key] = bucket;
    }
    throw new ValidationError('Invalid assign-user-role payload.', {
      fieldErrors,
    });
  }
}
