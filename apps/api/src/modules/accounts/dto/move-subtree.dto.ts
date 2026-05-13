/**
 * `MoveSubtreeDto` — request shape for
 * `POST /accounts/:id/move` (task 15.4).
 *
 * Requirement refs: 2.5 (transactional move), 2.6 (no-cycles),
 * 2.7 (no cross-tenant moves).
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

export interface MoveSubtreeInput {
  newParentAccountId: string;
}

export const MoveSubtreeSchema = z.object({
  newParentAccountId: z
    .string({ required_error: 'newParentAccountId is required' })
    .uuid('newParentAccountId must be a UUID'),
});

export class MoveSubtreeDto implements MoveSubtreeInput {
  @ApiProperty({
    description: 'UUID of the new parent account.',
    format: 'uuid',
  })
  newParentAccountId!: string;

  static parse(body: unknown): MoveSubtreeInput {
    const result = MoveSubtreeSchema.safeParse(body);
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

    throw new ValidationError('Invalid move-subtree payload.', {
      fieldErrors,
    });
  }
}
