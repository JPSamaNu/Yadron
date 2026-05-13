/**
 * `RegisterDto` — request shape for `POST /auth/register` (task 8.6).
 *
 * Validation lives in a zod schema, matching `LoginDto` conventions.
 * The controller feeds `request.body` through `RegisterDto.parse()`;
 * failures surface as `ValidationError` so the global HTTP filter
 * renders them as `VALIDATION_FAILED` envelopes with structured
 * per-field errors.
 *
 * Requirement refs: 1.1 (register + send verification email), 1.2
 * (default tenant-root account per registration), 1.3 (idempotent
 * retry on an unverified duplicate — the service layer handles that;
 * the DTO just normalizes input).
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

/**
 * Parsed registration payload. Email is already lower-cased and
 * trimmed; password, displayName, and countryCode reach the service
 * as-is so it can enforce domain-level constraints (Argon2id hash,
 * tenant-root ltree layout).
 */
export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  countryCode: string;
}

/**
 * Zod schema for the request body. Password length caps match OWASP
 * ASVS V2.1 recommendations: ≥ 8 chars minimum (strong passwords
 * measured by length; composition rules are deliberately absent),
 * ≤ 128 chars maximum (resist resource-exhaustion attacks where an
 * attacker submits multi-MB passwords to exhaust the Argon2id
 * worker).
 */
export const RegisterSchema = z.object({
  email: z
    .string({ required_error: 'email is required' })
    .trim()
    .min(1, 'email is required')
    .email('email is not a valid address')
    .max(255, 'email must be at most 255 characters')
    .transform((v) => v.toLowerCase()),
  password: z
    .string({ required_error: 'password is required' })
    .min(8, 'password must be at least 8 characters')
    .max(128, 'password must be at most 128 characters'),
  displayName: z
    .string({ required_error: 'displayName is required' })
    .trim()
    .min(1, 'displayName must not be empty')
    .max(120, 'displayName must be at most 120 characters'),
  countryCode: z
    .string()
    .trim()
    .length(2, 'countryCode must be a 2-letter ISO-3166 code')
    .transform((v) => v.toUpperCase())
    .default('MX'),
});

export class RegisterDto implements RegisterInput {
  @ApiProperty({
    description: 'Account email. Case-insensitive; normalized to lowercase.',
    example: 'owner@example.mx',
    format: 'email',
  })
  email!: string;

  @ApiProperty({
    description: 'Plaintext password. Hashed server-side with Argon2id.',
    example: 'correct horse battery staple',
    format: 'password',
    writeOnly: true,
    minLength: 8,
    maxLength: 128,
  })
  password!: string;

  @ApiProperty({
    description: 'Display name shown across the product UI.',
    example: 'Logística Norte SA',
    maxLength: 120,
  })
  displayName!: string;

  @ApiProperty({
    description: 'ISO 3166-1 alpha-2 country code. Defaults to MX.',
    example: 'MX',
    default: 'MX',
  })
  countryCode!: string;

  /**
   * Validate + normalize an unknown request body. Returns the
   * narrowed `RegisterInput` on success; throws `ValidationError`
   * with structured `fieldErrors` on any schema violation.
   */
  static parse(body: unknown): RegisterInput {
    const result = RegisterSchema.safeParse(body);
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

    throw new ValidationError('Invalid registration payload.', {
      fieldErrors,
    });
  }
}
