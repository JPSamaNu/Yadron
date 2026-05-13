/**
 * `CreateMarginPolicyDto` / `UpdateMarginPolicyDto` — request
 * shapes for the backoffice `/rates/margin-policies` endpoints
 * (task 19.9).
 *
 * Validation is zod-driven — matches the platform convention
 * (see `addresses/dto/*.dto.ts`). Every margin-shape invariant
 * (kind ⇒ required fields, non-negativity, tier ordering) lives
 * in {@link validateMarginShape} so the override DTOs reuse the
 * same checks.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

import {
  MarginShapeSchema,
  validateMarginShape,
} from './margin-shape.schema';

const ISO_8601_DATE = z
  .string()
  .datetime({ offset: true, message: 'must be an ISO-8601 date-time' })
  .transform((v) => new Date(v));

export const CreateMarginPolicySchema = z
  .object({
    carrierCatalogId: z.string().uuid('carrierCatalogId must be a UUID'),
    ...MarginShapeSchema,
    validFrom: ISO_8601_DATE,
    validTo: ISO_8601_DATE.nullable().optional(),
    active: z.boolean().optional().default(true),
  })
  .superRefine((value, ctx) => {
    validateMarginShape(value, ctx);
    if (value.validTo !== null && value.validTo !== undefined) {
      if (value.validTo.getTime() <= value.validFrom.getTime()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['validTo'],
          message: 'validTo must be strictly after validFrom',
        });
      }
    }
  });

export type CreateMarginPolicyInput = z.infer<typeof CreateMarginPolicySchema>;

export class CreateMarginPolicyDto {
  @ApiProperty({ format: 'uuid' })
  carrierCatalogId!: string;

  @ApiProperty({ enum: ['PERCENT', 'FLAT', 'TIERED'] })
  kind!: 'PERCENT' | 'FLAT' | 'TIERED';

  @ApiProperty({ required: false, nullable: true, example: 15 })
  percent?: number | null;

  @ApiProperty({ required: false, nullable: true, example: '25.0000' })
  flatAmount?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 'MXN' })
  flatCurrency?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: 'array',
    items: { type: 'object' },
  })
  tiers?:
    | ReadonlyArray<{ weightMaxKg: number; amount: string; currency: string }>
    | null;

  @ApiProperty({ format: 'date-time' })
  validFrom!: string;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  validTo?: string | null;

  @ApiProperty({ required: false, default: true })
  active?: boolean;

  static parse(body: unknown): CreateMarginPolicyInput {
    const result = CreateMarginPolicySchema.safeParse(body);
    if (result.success) return result.data;
    throwValidation('Invalid margin-policy payload.', result.error);
  }
}

export const UpdateMarginPolicySchema = z
  .object({
    ...MarginShapeSchema,
    validFrom: ISO_8601_DATE.optional(),
    validTo: ISO_8601_DATE.nullable().optional(),
    active: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    // Only enforce the shape rules when `kind` is present — a
    // patch that omits `kind` is a cell-level edit on an existing
    // row and we trust the DB row for the other fields.
    if (value.kind !== undefined) {
      validateMarginShape(
        {
          kind: value.kind,
          ...(value.percent !== undefined ? { percent: value.percent } : {}),
          ...(value.flatAmount !== undefined
            ? { flatAmount: value.flatAmount }
            : {}),
          ...(value.flatCurrency !== undefined
            ? { flatCurrency: value.flatCurrency }
            : {}),
          ...(value.tiers !== undefined ? { tiers: value.tiers } : {}),
        },
        ctx,
      );
    }
    if (
      value.validFrom !== undefined &&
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

export type UpdateMarginPolicyInput = z.infer<typeof UpdateMarginPolicySchema>;

export class UpdateMarginPolicyDto {
  static parse(body: unknown): UpdateMarginPolicyInput {
    const result = UpdateMarginPolicySchema.safeParse(body);
    if (result.success) return result.data;
    throwValidation('Invalid margin-policy patch.', result.error);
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
