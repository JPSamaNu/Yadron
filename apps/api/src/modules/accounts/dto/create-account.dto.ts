/**
 * `CreateAccountDto` — request shape for `POST /accounts` (task 15.1).
 *
 * Validation lives in a zod schema, matching the auth module's DTO
 * conventions. The controller feeds `request.body` through
 * `CreateAccountDto.parse()`; failures surface as `ValidationError`
 * rendered by the global HTTP filter as `VALIDATION_FAILED` envelopes.
 *
 * Requirement refs: 2.1 (root + child creation), 2.10 (settings).
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

/**
 * Parsed create-account payload.
 *
 * Optional members are typed with an explicit `| undefined` tail so the
 * shape matches the zod schema's `.optional()` output under
 * `exactOptionalPropertyTypes: true` — zod emits `T | undefined` on
 * missing keys, TS's strict flag treats `T?` and `T | undefined` as
 * distinct types.
 */
export interface CreateAccountInput {
  parentAccountId: string | null;
  name: string;
  countryCode: string;
  defaultCurrencyCode: string;
  taxDataSharingPolicy?: 'SHARE_DOWN' | 'ISOLATE' | undefined;
  billingModality?: 'PREPAID' | 'CREDIT' | undefined;
  creditLimit?: string | null | undefined;
  invoiceFrequency?:
    | 'PER_SHIPMENT'
    | 'DAILY'
    | 'WEEKLY'
    | 'MONTHLY'
    | 'OFF'
    | undefined;
}

/** Schema for the `POST /accounts` body. */
export const CreateAccountSchema = z.object({
  parentAccountId: z
    .string()
    .uuid('parentAccountId must be a UUID')
    .nullable()
    .default(null),
  name: z
    .string({ required_error: 'name is required' })
    .trim()
    .min(1, 'name must not be empty')
    .max(255, 'name must be at most 255 characters'),
  countryCode: z
    .string()
    .trim()
    .length(2, 'countryCode must be a 2-letter ISO-3166 code')
    .transform((v) => v.toUpperCase())
    .default('MX'),
  defaultCurrencyCode: z
    .string()
    .trim()
    .length(3, 'defaultCurrencyCode must be a 3-letter ISO-4217 code')
    .transform((v) => v.toUpperCase())
    .default('MXN'),
  taxDataSharingPolicy: z.enum(['SHARE_DOWN', 'ISOLATE']).optional(),
  billingModality: z.enum(['PREPAID', 'CREDIT']).optional(),
  /**
   * Credit limit as a decimal string (money cannot be a float — see
   * `i18n-and-money.md`). Accepts `null` to explicitly clear.
   */
  creditLimit: z
    .string()
    .regex(
      /^-?\d+(\.\d{1,4})?$/,
      'creditLimit must be a decimal string with at most 4 fraction digits',
    )
    .nullable()
    .optional(),
  invoiceFrequency: z
    .enum(['PER_SHIPMENT', 'DAILY', 'WEEKLY', 'MONTHLY', 'OFF'])
    .optional(),
});

export class CreateAccountDto implements CreateAccountInput {
  @ApiProperty({
    description:
      'Parent account id. `null` creates a new tenant root; a UUID creates a child under that parent.',
    example: null,
    nullable: true,
    type: String,
  })
  parentAccountId!: string | null;

  @ApiProperty({
    description: 'Display name for the new account.',
    example: 'Logística Norte SA',
    maxLength: 255,
  })
  name!: string;

  @ApiProperty({
    description: 'ISO 3166-1 alpha-2 country code.',
    example: 'MX',
    default: 'MX',
  })
  countryCode!: string;

  @ApiProperty({
    description: 'ISO 4217 currency code used for balances and quotes.',
    example: 'MXN',
    default: 'MXN',
  })
  defaultCurrencyCode!: string;

  @ApiProperty({ enum: ['SHARE_DOWN', 'ISOLATE'], required: false })
  taxDataSharingPolicy?: 'SHARE_DOWN' | 'ISOLATE';

  @ApiProperty({ enum: ['PREPAID', 'CREDIT'], required: false })
  billingModality?: 'PREPAID' | 'CREDIT';

  @ApiProperty({
    description: 'Credit limit as a decimal string (e.g. "1000.00").',
    required: false,
    nullable: true,
    type: String,
  })
  creditLimit?: string | null;

  @ApiProperty({
    enum: ['PER_SHIPMENT', 'DAILY', 'WEEKLY', 'MONTHLY', 'OFF'],
    required: false,
  })
  invoiceFrequency?:
    | 'PER_SHIPMENT'
    | 'DAILY'
    | 'WEEKLY'
    | 'MONTHLY'
    | 'OFF';

  static parse(body: unknown): CreateAccountInput {
    const result = CreateAccountSchema.safeParse(body);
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

    throw new ValidationError('Invalid create-account payload.', {
      fieldErrors,
    });
  }
}
