/**
 * `CreateRateCardDto` / `CreateRateRowDto` — request shapes for
 * the `/rates/cards` + `/rates/cards/:id/rows` endpoints
 * (task 19.9).
 *
 * The rate card / rate row domain lives under `carriers` — this
 * DTO is the backoffice HTTP surface that routes CRUD through
 * `CarrierRateCardService`.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

const ISO_8601_DATE = z
  .string()
  .datetime({ offset: true, message: 'must be an ISO-8601 date-time' })
  .transform((v) => new Date(v));

const DECIMAL_4 = /^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/;
const DECIMAL_3 = /^(?:0|[1-9]\d*)(?:\.\d{1,3})?$/;

export const CreateRateCardSchema = z
  .object({
    carrierCatalogId: z.string().uuid('carrierCatalogId must be a UUID'),
    name: z.string().trim().min(1).max(255),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/, 'currency must be ISO-4217 alpha-3')
      .default('MXN'),
    validFrom: ISO_8601_DATE,
    validTo: ISO_8601_DATE.nullable().optional(),
    active: z.boolean().optional().default(true),
  })
  .superRefine((value, ctx) => {
    if (
      value.validTo !== null &&
      value.validTo !== undefined &&
      value.validTo.getTime() <= value.validFrom.getTime()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['validTo'],
        message: 'validTo must be strictly after validFrom',
      });
    }
  });

export type CreateRateCardInput = z.infer<typeof CreateRateCardSchema>;

export class CreateRateCardDto {
  @ApiProperty({ format: 'uuid' })
  carrierCatalogId!: string;

  @ApiProperty({ example: '2026 MX estándar' })
  name!: string;

  @ApiProperty({ default: 'MXN' })
  currency!: string;

  @ApiProperty({ format: 'date-time' })
  validFrom!: string;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  validTo?: string | null;

  @ApiProperty({ required: false, default: true })
  active?: boolean;

  static parse(body: unknown): CreateRateCardInput {
    const result = CreateRateCardSchema.safeParse(body);
    if (result.success) return result.data;
    throwValidation('Invalid rate-card payload.', result.error);
  }
}

export const CreateRateRowSchema = z.object({
  fromCountry: z
    .string()
    .regex(/^[A-Z]{2}$/i, 'fromCountry must be ISO-3166-1 alpha-2')
    .transform((v) => v.toUpperCase()),
  fromZone: z.string().trim().min(1).max(32),
  toCountry: z
    .string()
    .regex(/^[A-Z]{2}$/i, 'toCountry must be ISO-3166-1 alpha-2')
    .transform((v) => v.toUpperCase()),
  toZone: z.string().trim().min(1).max(32),
  weightMin: z.string().regex(DECIMAL_3, 'weightMin must be a decimal'),
  weightMax: z.string().regex(DECIMAL_3, 'weightMax must be a decimal'),
  price: z.string().regex(DECIMAL_4, 'price must be a non-negative decimal'),
  minCharge: z
    .string()
    .regex(DECIMAL_4, 'minCharge must be a non-negative decimal')
    .nullable()
    .optional(),
});

export type CreateRateRowInput = z.infer<typeof CreateRateRowSchema>;

export class CreateRateRowDto {
  static parse(body: unknown): CreateRateRowInput {
    const result = CreateRateRowSchema.safeParse(body);
    if (result.success) return result.data;
    throwValidation('Invalid rate-row payload.', result.error);
  }
}

function throwValidation(message: string, err: z.ZodError): never {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '(root)';
    const bucket = fieldErrors[key] ?? [];
    bucket.push(issue.message);
    fieldErrors[key] = bucket;
  }
  throw new ValidationError(message, { fieldErrors });
}
