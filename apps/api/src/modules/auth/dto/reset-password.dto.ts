/**
 * `ResetPasswordDto` — request shape for `POST /auth/reset-password`
 * (task 8.7).
 *
 * Consumes the single-use token delivered by the password-reset
 * email and the new password. Both constraints mirror the
 * registration DTO (8–128 characters) — a single code path means
 * the reset flow can never land a password the register flow would
 * have rejected.
 *
 * Requirement refs: 1.8 (reset token delivery), 1.9 (successful
 * reset revokes every refresh token for the user).
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

/** Parsed + validated reset-password payload. */
export interface ResetPasswordInput {
  /** Single-use reset token (the raw value delivered in the email). */
  token: string;
  /** Plaintext new password. Hashed downstream via PasswordHasherService. */
  newPassword: string;
}

/**
 * Zod schema for the request body.
 *
 * - `token`: any non-empty string. Length + character-set checks
 *   happen at the store layer (the mint path always produces 43
 *   base64url chars; a tampered token simply fails the hash lookup).
 * - `newPassword`: 8–128 characters, matching {@link RegisterDto}.
 *   OWASP ASVS V2.1 — minimum length, no composition rules, upper
 *   cap bounds server-side Argon2id work.
 */
export const ResetPasswordSchema = z.object({
  token: z
    .string({ required_error: 'token is required' })
    .min(1, 'token is required'),
  newPassword: z
    .string({ required_error: 'newPassword is required' })
    .min(8, 'newPassword must be at least 8 characters')
    .max(128, 'newPassword must be at most 128 characters'),
});

export class ResetPasswordDto implements ResetPasswordInput {
  @ApiProperty({
    description:
      'Single-use reset token delivered by the password-reset email.',
    example: '8xY8qT0nWq...',
  })
  token!: string;

  @ApiProperty({
    description:
      'Plaintext new password. Hashed server-side with Argon2id before persistence.',
    example: 'correct horse battery staple',
    format: 'password',
    writeOnly: true,
    minLength: 8,
    maxLength: 128,
  })
  newPassword!: string;

  /**
   * Validate an unknown request body. Returns the narrowed
   * `ResetPasswordInput` on success; throws `ValidationError` with
   * structured `fieldErrors` on any schema violation.
   */
  static parse(body: unknown): ResetPasswordInput {
    const result = ResetPasswordSchema.safeParse(body);
    if (result.success) {
      return {
        token: result.data.token,
        newPassword: result.data.newPassword,
      };
    }

    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      const bucket = fieldErrors[key] ?? [];
      bucket.push(issue.message);
      fieldErrors[key] = bucket;
    }

    throw new ValidationError('Invalid reset-password payload.', {
      fieldErrors,
    });
  }
}
