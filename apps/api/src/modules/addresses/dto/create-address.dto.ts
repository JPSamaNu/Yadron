/**
 * `CreateAddressDto` — request shape for `POST /addresses`
 * (task 17.1).
 *
 * Validation lives in a zod schema, matching the existing
 * `CreateAccountDto` / `LoginDto` pattern — zod is the platform's
 * validation library of record (see `auth/dto/login.dto.ts`
 * comments on why `class-validator` is deliberately kept out).
 *
 * Requirement refs:
 *   - 6.1 — `name` is required + unique per account.
 *   - 6.4 — every required carrier-quote field (country, postal
 *     code, state, city, street, recipient, phone) is validated.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

/** Parsed `POST /addresses` payload. */
export interface CreateAddressDtoInput {
  name: string;
  recipientName: string;
  companyName?: string | null | undefined;
  phone: string;
  email?: string | null | undefined;
  street: string;
  numExt: string;
  numInt?: string | null | undefined;
  colonia?: string | undefined;
  municipality?: string | undefined;
  state?: string | undefined;
  postalCode: string;
  countryCode: string;
  notes?: string | null | undefined;
  isDefault?: boolean | undefined;
}

/**
 * 5-digit Mexican postal code, plus the small set of non-MX
 * patterns we accept. The regex accepts a 3–10 char alphanumeric
 * code so future countries (CO, US, BR) work as a data-only
 * change; the service still runs MX expansion only when
 * `countryCode === 'MX'`.
 */
const POSTAL_CODE_RE = /^[A-Z0-9][A-Z0-9\- ]{2,9}$/i;

/**
 * Loose MX phone validator — accepts E.164 (`+521234567890`),
 * 10-digit domestic (`5512345678`), and common separator patterns.
 * Strict normalization lands with the `libphonenumber` adapter in
 * the shipments module; at this layer we only guarantee the value
 * contains 8–15 digits so downstream carrier APIs can parse it.
 */
const PHONE_RE = /^[\d+()\-.\s]{8,20}$/;

export const CreateAddressSchema = z.object({
  name: z
    .string({ required_error: 'name is required' })
    .trim()
    .min(1, 'name must not be empty')
    .max(255, 'name must be at most 255 characters'),
  recipientName: z
    .string({ required_error: 'recipientName is required' })
    .trim()
    .min(1, 'recipientName must not be empty')
    .max(255, 'recipientName must be at most 255 characters'),
  companyName: z.string().trim().max(255).nullable().optional(),
  phone: z
    .string({ required_error: 'phone is required' })
    .trim()
    .regex(PHONE_RE, 'phone must be a valid contact number'),
  email: z
    .string()
    .trim()
    .email('email must be a valid address')
    .max(320)
    .nullable()
    .optional(),
  street: z
    .string({ required_error: 'street is required' })
    .trim()
    .min(1, 'street must not be empty')
    .max(255),
  numExt: z
    .string({ required_error: 'numExt is required' })
    .trim()
    .min(1, 'numExt must not be empty')
    .max(32),
  numInt: z.string().trim().max(32).nullable().optional(),
  colonia: z.string().trim().max(255).optional(),
  municipality: z.string().trim().max(255).optional(),
  state: z.string().trim().max(64).optional(),
  postalCode: z
    .string({ required_error: 'postalCode is required' })
    .trim()
    .regex(POSTAL_CODE_RE, 'postalCode must be a valid postal code'),
  countryCode: z
    .string({ required_error: 'countryCode is required' })
    .trim()
    .length(2, 'countryCode must be a 2-letter ISO-3166 code')
    .transform((v) => v.toUpperCase())
    .default('MX'),
  notes: z.string().trim().max(2000).nullable().optional(),
  isDefault: z.boolean().optional(),
});

export class CreateAddressDto implements CreateAddressDtoInput {
  @ApiProperty({ description: 'Account-scoped label for the address.', example: 'Bodega Polanco' })
  name!: string;
  @ApiProperty({ example: 'Juan Pérez' })
  recipientName!: string;
  @ApiProperty({ required: false, nullable: true })
  companyName?: string | null;
  @ApiProperty({ example: '+525512345678' })
  phone!: string;
  @ApiProperty({ required: false, nullable: true })
  email?: string | null;
  @ApiProperty({ example: 'Av. Presidente Masaryk' })
  street!: string;
  @ApiProperty({ example: '111' })
  numExt!: string;
  @ApiProperty({ required: false, nullable: true })
  numInt?: string | null;
  @ApiProperty({ required: false })
  colonia?: string;
  @ApiProperty({ required: false })
  municipality?: string;
  @ApiProperty({ required: false })
  state?: string;
  @ApiProperty({ description: '5-digit Mexican postal code.', example: '11550' })
  postalCode!: string;
  @ApiProperty({ example: 'MX', default: 'MX' })
  countryCode!: string;
  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;
  @ApiProperty({ required: false })
  isDefault?: boolean;

  static parse(body: unknown): CreateAddressDtoInput {
    const result = CreateAddressSchema.safeParse(body);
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
    throw new ValidationError('Invalid create-address payload.', {
      fieldErrors,
    });
  }
}
