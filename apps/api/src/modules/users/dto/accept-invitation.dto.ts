/**
 * `AcceptInvitationDto` — request shape for
 * `POST /users/invitations/:id/accept` (task 16.1).
 *
 * Requirement refs: 4.2 (accept creates the User, applies rolesToGrant).
 *
 * The invitation id is routed via the URL; the raw single-use token is
 * submitted in the body so it never ends up in URL access logs or
 * browser history.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

export interface AcceptInvitationInput {
  token: string;
  password: string;
  displayName: string;
}

export const AcceptInvitationSchema = z.object({
  token: z
    .string({ required_error: 'token is required' })
    .trim()
    .min(1, 'token must not be empty')
    .max(512, 'token is too long'),
  password: z
    .string({ required_error: 'password is required' })
    // Match the registration flow's floor — 12 is the OWASP 2023
    // recommendation for user-chosen passwords. The hasher rejects
    // empty input; the length floor here keeps the UI contract
    // consistent with `/auth/register`.
    .min(12, 'password must be at least 12 characters')
    .max(1024, 'password must be at most 1024 characters'),
  displayName: z
    .string({ required_error: 'displayName is required' })
    .trim()
    .min(1, 'displayName must not be empty')
    .max(255, 'displayName must be at most 255 characters'),
});

export class AcceptInvitationDto implements AcceptInvitationInput {
  @ApiProperty({
    description: 'Raw single-use invitation token (base64url, 32 bytes).',
  })
  token!: string;

  @ApiProperty({
    description: 'Password for the newly-created user.',
    minLength: 12,
  })
  password!: string;

  @ApiProperty({
    description: 'Display name shown in the UI.',
    maxLength: 255,
  })
  displayName!: string;

  static parse(body: unknown): AcceptInvitationInput {
    const result = AcceptInvitationSchema.safeParse(body);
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
    throw new ValidationError('Invalid accept-invitation payload.', {
      fieldErrors,
    });
  }
}
