/**
 * `CreateRateOverrideDto` / `UpdateRateOverrideDto` — request
 * shapes for the `/rates/overrides/:target` endpoints (task 19.9).
 *
 * The three override tables share shape, so the DTO carries a
 * `target` discriminator and a single target-id field
 * (`userId` / `userGroupId` / `accountId`).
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

const UUID = z.string().uuid('must be a UUID');

const BaseOverrideShape = {
  carrierCatalogId: UUID,
  serviceCode: z.string().trim().min(1).max(64).nullable().optional(),
  ...MarginShapeSchema,
  validFrom: ISO_8601_DATE,
  validTo: ISO_8601_DATE.nullable().optional(),
  active: z.boolean().optional().default(true),
};

export const CreateUserRateOverrideSchema = z
  .object({
    target: z.literal('USER'),
    userId: UUID,
    ...BaseOverrideShape,
  })
  .superRefine(validateMarginShape);

export const CreateGroupRateOverrideSchema = z
  .object({
    target: z.literal('GROUP'),
    userGroupId: UUID,
    ...BaseOverrideShape,
  })
  .superRefine(validateMarginShape);

export const CreateAccountRateOverrideSchema = z
  .object({
    target: z.literal('ACCOUNT'),
    accountId: UUID,
    ...BaseOverrideShape,
  })
  .superRefine(validateMarginShape);

export const CreateRateOverrideSchema = z.discriminatedUnion('target', [
  CreateUserRateOverrideSchema.innerType(),
  CreateGroupRateOverrideSchema.innerType(),
  CreateAccountRateOverrideSchema.innerType(),
]);

export type CreateRateOverrideInput = z.infer<typeof CreateRateOverrideSchema>;

export class CreateRateOverrideDto {
  @ApiProperty({ enum: ['USER', 'GROUP', 'ACCOUNT'] })
  target!: 'USER' | 'GROUP' | 'ACCOUNT';

  @ApiProperty({ required: false, format: 'uuid' })
  userId?: string;
  @ApiProperty({ required: false, format: 'uuid' })
  userGroupId?: string;
  @ApiProperty({ required: false, format: 'uuid' })
  accountId?: string;

  @ApiProperty({ format: 'uuid' })
  carrierCatalogId!: string;

  @ApiProperty({ required: false, nullable: true })
  serviceCode?: string | null;

  @ApiProperty({ enum: ['PERCENT', 'FLAT', 'TIERED'] })
  kind!: 'PERCENT' | 'FLAT' | 'TIERED';

  @ApiProperty({ required: false, nullable: true })
  percent?: number | null;

  @ApiProperty({ required: false, nullable: true })
  flatAmount?: string | null;

  @ApiProperty({ required: false, nullable: true })
  flatCurrency?: string | null;

  @ApiProperty({ required: false, nullable: true, type: 'array' })
  tiers?:
    | ReadonlyArray<{ weightMaxKg: number; amount: string; currency: string }>
    | null;

  @ApiProperty({ format: 'date-time' })
  validFrom!: string;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  validTo?: string | null;

  @ApiProperty({ required: false, default: true })
  active?: boolean;

  static parse(body: unknown): CreateRateOverrideInput {
    // Re-validate with the discriminated union — the composed
    // schema runs superRefine inside each branch.
    const union = z
      .object({ target: z.enum(['USER', 'GROUP', 'ACCOUNT']) })
      .passthrough()
      .parse(body as object);

    const schema =
      union.target === 'USER'
        ? CreateUserRateOverrideSchema
        : union.target === 'GROUP'
          ? CreateGroupRateOverrideSchema
          : CreateAccountRateOverrideSchema;

    const result = schema.safeParse(body);
    if (result.success) return result.data as CreateRateOverrideInput;
    throwValidation('Invalid rate-override payload.', result.error);
  }
}

export const UpdateRateOverrideSchema = z
  .object({
    serviceCode: z.string().trim().min(1).max(64).nullable().optional(),
    ...MarginShapeSchema,
    validFrom: ISO_8601_DATE.optional(),
    validTo: ISO_8601_DATE.nullable().optional(),
    active: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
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

export type UpdateRateOverrideInput = z.infer<typeof UpdateRateOverrideSchema>;

export class UpdateRateOverrideDto {
  static parse(body: unknown): UpdateRateOverrideInput {
    const result = UpdateRateOverrideSchema.safeParse(body);
    if (result.success) return result.data;
    throwValidation('Invalid rate-override patch.', result.error);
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
