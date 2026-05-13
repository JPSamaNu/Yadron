/**
 * `UpdateAccountSettingsDto` — request shape for
 * `PATCH /accounts/:id/settings` (task 15.6).
 *
 * Requirement refs: 2.10 — per-account settings CRUD.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

export interface UpdateAccountSettingsInput {
  taxDataSharingPolicy?: 'SHARE_DOWN' | 'ISOLATE' | undefined;
  billingModality?: 'PREPAID' | 'CREDIT' | undefined;
  creditLimit?: string | null | undefined;
  defaultCurrencyCode?: string | undefined;
  countryCode?: string | undefined;
  invoiceFrequency?:
    | 'PER_SHIPMENT'
    | 'DAILY'
    | 'WEEKLY'
    | 'MONTHLY'
    | 'OFF'
    | undefined;
}

/**
 * Settings patch schema. All fields are optional — PATCH semantics:
 * only the keys the caller sends are updated. `creditLimit: null`
 * clears the column. Schema refuses an entirely empty body so
 * callers can't silently no-op with a zero-field PATCH.
 */
export const UpdateAccountSettingsSchema = z
  .object({
    taxDataSharingPolicy: z.enum(['SHARE_DOWN', 'ISOLATE']).optional(),
    billingModality: z.enum(['PREPAID', 'CREDIT']).optional(),
    creditLimit: z
      .string()
      .regex(
        /^-?\d+(\.\d{1,4})?$/,
        'creditLimit must be a decimal string with at most 4 fraction digits',
      )
      .nullable()
      .optional(),
    defaultCurrencyCode: z
      .string()
      .trim()
      .length(3, 'defaultCurrencyCode must be a 3-letter ISO-4217 code')
      .transform((v) => v.toUpperCase())
      .optional(),
    countryCode: z
      .string()
      .trim()
      .length(2, 'countryCode must be a 2-letter ISO-3166 code')
      .transform((v) => v.toUpperCase())
      .optional(),
    invoiceFrequency: z
      .enum(['PER_SHIPMENT', 'DAILY', 'WEEKLY', 'MONTHLY', 'OFF'])
      .optional(),
  })
  .refine(
    (v) => Object.values(v).some((x) => x !== undefined),
    { message: 'At least one setting must be provided.' },
  );

export class UpdateAccountSettingsDto
  implements UpdateAccountSettingsInput
{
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

  @ApiProperty({ required: false })
  defaultCurrencyCode?: string;

  @ApiProperty({ required: false })
  countryCode?: string;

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

  static parse(body: unknown): UpdateAccountSettingsInput {
    const result = UpdateAccountSettingsSchema.safeParse(body);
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

    throw new ValidationError('Invalid settings payload.', {
      fieldErrors,
    });
  }
}
