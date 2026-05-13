/**
 * `ForgotPasswordDto` — request shape for `POST /auth/forgot-password`
 * (task 8.7).
 *
 * The endpoint accepts only the user's email: the server looks up the
 * matching account (if any), mints a password-reset token, and hands
 * it to the mailer. Validation mirrors {@link LoginDto} — zod schema
 * with a lower-cased / trimmed transform — so downstream code never
 * needs to normalize again.
 *
 * Requirement refs: 1.8 (single-use reset token delivered by email
 * with a 60-minute expiry).
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

/** Parsed + validated forgot-password payload. */
export interface ForgotPasswordInput {
  /** Lower-cased, trimmed email. Normalization happens at parse time. */
  email: string;
}

/**
 * Zod schema for the request body.
 *
 * `.max(255)` matches the registration DTO — the RFC-5321 practical
 * ceiling on the local-part + domain — and bounds the amount of
 * string work the service has to do before looking the user up. The
 * lower-case + trim transforms keep the lookup canonical regardless
 * of how the client wrote the address.
 */
export const ForgotPasswordSchema = z.object({
  email: z
    .string({ required_error: 'email is required' })
    .trim()
    .min(1, 'email is required')
    .email('email is not a valid address')
    .max(255, 'email must be at most 255 characters')
    .transform((v) => v.toLowerCase()),
});

export class ForgotPasswordDto implements ForgotPasswordInput {
  @ApiProperty({
    description: 'Account email. Case-insensitive; normalized to lowercase.',
    example: 'owner@example.mx',
    format: 'email',
    maxLength: 255,
  })
  email!: string;

  /**
   * Validate + normalize an unknown request body. Returns the
   * narrowed `ForgotPasswordInput` on success; throws
   * `ValidationError` with structured `fieldErrors` on any schema
   * violation.
   */
  static parse(body: unknown): ForgotPasswordInput {
    const result = ForgotPasswordSchema.safeParse(body);
    if (result.success) {
      return { email: result.data.email };
    }

    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      const bucket = fieldErrors[key] ?? [];
      bucket.push(issue.message);
      fieldErrors[key] = bucket;
    }

    throw new ValidationError('Invalid forgot-password payload.', {
      fieldErrors,
    });
  }
}
