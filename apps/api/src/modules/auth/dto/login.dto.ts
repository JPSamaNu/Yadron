/**
 * `LoginDto` — request shape for `POST /auth/login` (task 8.4).
 *
 * Validation lives in a zod schema, matching the codebase convention set
 * by `infra/config/env.ts` — zod is the platform's validation library
 * of record. We keep `class-validator` out of the tree so the whole
 * backend speaks one validation dialect (requirement 23.6 + the design
 * §4.2 rule that each concern has exactly one library).
 *
 * The exported `LoginDto` class is a lightweight runtime wrapper: the
 * controller feeds `request.body` through `LoginDto.parse()`, which
 * runs the zod schema and returns a narrowly-typed object. The class
 * shape is also what `@nestjs/swagger`'s `@ApiBody` picks up for the
 * generated OpenAPI schema (registered per-property via decorators so
 * the doc stays in sync with the runtime contract).
 *
 * Requirement refs: 1.4 (login endpoint accepts email + password).
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

/**
 * Parsed + validated login payload. The controller only reads from this
 * object — never from the raw request body — so any later change to the
 * wire contract lands in exactly one schema.
 */
export interface LoginInput {
  /** Lower-cased email (normalization is part of the schema). */
  email: string;
  /** Raw plaintext password — hashed by `PasswordHasherService` downstream. */
  password: string;
  /**
   * Optional 6-digit TOTP code (task 8.8). When the authenticating
   * user has MFA enrolled, the controller rejects the attempt with
   * `AUTH_MFA_REQUIRED` if this field is missing. The frontend then
   * re-prompts and retries `/auth/login` with the code.
   */
  totpToken?: string;
}

/**
 * Zod schema for the request body.
 *
 * - `email`: non-empty, `z.string().email()` for RFC-ish shape, then
 *   lower-cased so the unique-per-tenant lookup in `UserRepository` matches
 *   the case-insensitive citext column regardless of how the client wrote
 *   it. A leading/trailing whitespace trim keeps paste-from-browser safe.
 * - `password`: non-empty; we do NOT enforce a minimum length here
 *   because rejecting on login would leak "this password is too short
 *   for this tenant" to an attacker. Minimum-length enforcement lives
 *   on registration and password-reset (task 8.5 / 8.7). An empty
 *   password short-circuits to `AUTH_INVALID_CREDENTIALS` downstream.
 */
export const LoginSchema = z.object({
  email: z
    .string({ required_error: 'email is required' })
    .trim()
    .min(1, 'email is required')
    .email('email is not a valid address')
    .transform((v) => v.toLowerCase()),
  password: z
    .string({ required_error: 'password is required' })
    .min(1, 'password is required'),
  totpToken: z
    .string()
    .regex(/^\d{6}$/, 'totpToken must be a 6-digit numeric code')
    .optional(),
});

/**
 * Nest/Swagger DTO wrapper. Exposes a `parse` static that the controller
 * uses at request entry; failures surface as `ValidationError` so the
 * global HTTP filter returns a `VALIDATION_FAILED` envelope with the
 * structured zod issues in `details.fieldErrors`.
 *
 * The instance properties are annotated with `@ApiProperty` so the
 * OpenAPI schema lists them correctly — `LoginDto` is passed to
 * `@ApiBody({ type: LoginDto })` on the controller.
 */
export class LoginDto implements LoginInput {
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
  })
  password!: string;

  @ApiProperty({
    description:
      'Optional 6-digit TOTP code. Required when the user has MFA enrolled; ' +
      'the server responds with AUTH_MFA_REQUIRED when the field is missing.',
    example: '123456',
    required: false,
    pattern: '^\\d{6}$',
  })
  totpToken?: string;

  /**
   * Validate + normalize an unknown request body. Throws
   * `ValidationError` on any schema violation; returns the narrowed
   * `LoginInput` on success. The controller is responsible for
   * surfacing errors to the client via the global exception filter.
   */
  static parse(body: unknown): LoginInput {
    const result = LoginSchema.safeParse(body);
    if (result.success) {
      const { email, password, totpToken } = result.data;
      const narrowed: LoginInput = { email, password };
      if (totpToken !== undefined) narrowed.totpToken = totpToken;
      return narrowed;
    }

    // Flatten into `{ field: [msg, ...] }` so the client can render
    // per-field messages without re-walking the zod issue tree.
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      const bucket = fieldErrors[key] ?? [];
      bucket.push(issue.message);
      fieldErrors[key] = bucket;
    }

    throw new ValidationError('Invalid login payload.', { fieldErrors });
  }
}
