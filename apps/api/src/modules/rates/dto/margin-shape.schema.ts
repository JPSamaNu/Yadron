/**
 * Shared zod schema fragment describing the margin-shape columns
 * (`kind`, `percent`, `flatAmount`, `flatCurrency`, `tiers`) that
 * {@link MarginPolicy} rows and the three override tables all
 * carry (task 19.1 / 19.5).
 *
 * Keeping the validation in one place lets the margin-policy DTO,
 * the three override DTOs, and any future tenant-level shape share
 * a single source of truth for:
 *   - non-negativity of `percent` + `flatAmount` (requirement 9.5).
 *   - kind-specific required fields (`PERCENT` ⇒ `percent`,
 *     `FLAT` ⇒ `flatAmount` + `flatCurrency`, `TIERED` ⇒
 *     `tiers[]`).
 *   - tier ordering + non-empty enforcement (requirement 15.6).
 */

import { z } from 'zod';

const ISO_4217 = /^[A-Z]{3}$/;
const DECIMAL_WITH_OPTIONAL_FRACTION = /^\d+(\.\d{1,4})?$/;
const NON_NEGATIVE_DECIMAL = /^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/;

const nonNegativeDecimalString = z
  .string()
  .regex(
    NON_NEGATIVE_DECIMAL,
    'must be a non-negative decimal with at most 4 fraction digits',
  );

const nonNegativePercent = z
  .number()
  .finite()
  .min(0, 'percent must be >= 0');

const tierSchema = z.object({
  weightMaxKg: z.number().finite().positive(),
  amount: z
    .string()
    .regex(
      DECIMAL_WITH_OPTIONAL_FRACTION,
      'tier amount must be a non-negative decimal',
    ),
  currency: z
    .string()
    .regex(ISO_4217, 'currency must be ISO-4217 alpha-3 uppercase'),
});

/**
 * The discriminated margin-shape schema. Usage:
 *
 * ```ts
 * const MyDto = z.object({
 *   ...commonFields,
 *   ...MarginShapeSchema,
 * });
 * ```
 *
 * `superRefine` runs after the discriminated-union narrowing so
 * kind-specific rules see the narrowed value — e.g. `PERCENT`
 * branch always has `percent` populated.
 */
export const MarginShapeSchema = {
  kind: z.enum(['PERCENT', 'FLAT', 'TIERED']),
  percent: nonNegativePercent.optional().nullable(),
  flatAmount: nonNegativeDecimalString.optional().nullable(),
  flatCurrency: z
    .string()
    .regex(ISO_4217, 'flatCurrency must be ISO-4217 alpha-3 uppercase')
    .optional()
    .nullable(),
  tiers: z.array(tierSchema).optional().nullable(),
};

/**
 * Validates the kind ⇒ required-field mapping + tier ordering.
 * Call as `.superRefine(validateMarginShape)` on a zod schema that
 * includes {@link MarginShapeSchema} fields.
 */
export function validateMarginShape(
  value: {
    kind: 'PERCENT' | 'FLAT' | 'TIERED';
    percent?: number | null | undefined;
    flatAmount?: string | null | undefined;
    flatCurrency?: string | null | undefined;
    tiers?: readonly { weightMaxKg: number; amount: string; currency: string }[] | null | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  switch (value.kind) {
    case 'PERCENT': {
      if (value.percent === undefined || value.percent === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['percent'],
          message: 'percent is required when kind is PERCENT',
        });
      }
      if (value.flatAmount !== undefined && value.flatAmount !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['flatAmount'],
          message: 'flatAmount is only allowed when kind is FLAT',
        });
      }
      if (value.tiers !== undefined && value.tiers !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['tiers'],
          message: 'tiers is only allowed when kind is TIERED',
        });
      }
      return;
    }
    case 'FLAT': {
      if (
        value.flatAmount === undefined ||
        value.flatAmount === null ||
        value.flatCurrency === undefined ||
        value.flatCurrency === null
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['flatAmount'],
          message: 'flatAmount + flatCurrency are required when kind is FLAT',
        });
      }
      if (value.percent !== undefined && value.percent !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['percent'],
          message: 'percent is only allowed when kind is PERCENT',
        });
      }
      return;
    }
    case 'TIERED': {
      if (
        value.tiers === undefined ||
        value.tiers === null ||
        value.tiers.length === 0
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['tiers'],
          message: 'tiers[] must be non-empty when kind is TIERED',
        });
        return;
      }
      // Tier ordering — ascending by weightMaxKg.
      for (let i = 1; i < value.tiers.length; i += 1) {
        const prev = value.tiers[i - 1];
        const curr = value.tiers[i];
        if (prev === undefined || curr === undefined) continue;
        if (curr.weightMaxKg <= prev.weightMaxKg) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['tiers', i, 'weightMaxKg'],
            message:
              'tiers must be strictly ascending by weightMaxKg',
          });
        }
      }
      return;
    }
  }
}
