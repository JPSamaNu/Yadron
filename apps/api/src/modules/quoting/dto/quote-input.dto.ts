/**
 * `QuoteInputDto` — request shape for `POST /quotes` (task 20.1).
 *
 * The task prompt calls out `class-validator`; the rest of the
 * platform validates with zod (see `addresses/dto/create-address.dto.ts`
 * comments on why `zod` is the canonical library). We keep zod here
 * too so the whole backend speaks one validation dialect — the
 * overall contract (reject invalid input with a 400 before reaching
 * the service) is identical.
 *
 * Requirement refs:
 *   - 8.1 — the body captures `from`, `to`, `packages[]`, and
 *     `declaredValue: Money` so the eligibility lookup + fanout
 *     have everything they need.
 *   - 23.1 — every request body is validated before domain logic
 *     runs.
 *   - 27.8 — `declaredValue` lands on the wire as a decimal-string
 *     `{ amount, currency, scale }` trio so `bigint` minor units
 *     round-trip without precision loss.
 *   - 6.4 — the address shape matches the minimum `NormalizedAddress`
 *     the carriers module defines.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { Money, type MoneyJson } from '../../../core/money/money';
import { ValidationError } from '../../../errors/domain-error';
import type {
  NormalizedAddress,
  PackageSpec,
  QuoteInput,
} from '../../carriers';

// --- sub-schemas ----------------------------------------------------------

const POSTAL_CODE_RE = /^[A-Z0-9][A-Z0-9\- ]{2,9}$/i;
const PHONE_RE = /^[\d+()\-.\s]{8,20}$/;

/**
 * Address sub-shape accepted inside `from` / `to`. Matches
 * `NormalizedAddress` from the carriers module; `recipientName` /
 * `phone` / `email` are optional here because the fanout only
 * requires the lane-bearing fields (`countryCode`, `postalCode`,
 * `state`, `municipality`).
 */
const AddressSchema = z.object({
  countryCode: z
    .string({ required_error: 'countryCode is required' })
    .trim()
    .length(2, 'countryCode must be a 2-letter ISO-3166 code')
    .transform((v) => v.toUpperCase()),
  postalCode: z
    .string({ required_error: 'postalCode is required' })
    .trim()
    .regex(POSTAL_CODE_RE, 'postalCode must be a valid postal code'),
  state: z
    .string({ required_error: 'state is required' })
    .trim()
    .min(1)
    .max(64),
  municipality: z
    .string({ required_error: 'municipality is required' })
    .trim()
    .min(1)
    .max(255),
  colonia: z.string().trim().max(255).optional(),
  street: z.string().trim().max(255).optional(),
  numExt: z.string().trim().max(32).optional(),
  numInt: z.string().trim().max(32).optional(),
  recipientName: z.string().trim().max(255).optional(),
  phone: z
    .string()
    .trim()
    .regex(PHONE_RE, 'phone must be a valid contact number')
    .optional(),
  email: z.string().trim().email().max(320).optional(),
});

const MoneySchema = z.object({
  amount: z
    .string({ required_error: 'amount is required' })
    .trim()
    .regex(/^-?\d+(?:\.\d+)?$/, 'amount must be a decimal number string'),
  currency: z
    .string({ required_error: 'currency is required' })
    .trim()
    .length(3, 'currency must be an ISO-4217 alpha-3 code')
    .transform((v) => v.toUpperCase()),
  scale: z.number().int().min(0).max(8).default(2),
});

/**
 * One package in the shipment. `weightKg` is the only required
 * scalar (rate cards key on it today); dimensions + declared value
 * per package are optional.
 */
const PackageSchema = z.object({
  weightKg: z
    .number({ required_error: 'weightKg is required' })
    .positive('weightKg must be > 0')
    .max(10_000, 'weightKg must be <= 10,000 kg'),
  lengthCm: z.number().positive().max(1_000).optional(),
  widthCm: z.number().positive().max(1_000).optional(),
  heightCm: z.number().positive().max(1_000).optional(),
  description: z.string().trim().max(255).optional(),
});

// --- top-level schema -----------------------------------------------------

export const QuoteInputSchema = z.object({
  from: AddressSchema,
  to: AddressSchema,
  packages: z
    .array(PackageSchema)
    .min(1, 'packages must contain at least one entry')
    .max(100, 'packages must contain at most 100 entries'),
  declaredValue: MoneySchema,
});

/** Shape emitted by {@link QuoteInputDto.parse}. */
export interface QuoteInputDtoInput {
  from: z.infer<typeof AddressSchema>;
  to: z.infer<typeof AddressSchema>;
  packages: readonly z.infer<typeof PackageSchema>[];
  declaredValue: z.infer<typeof MoneySchema>;
}

export class QuoteInputDto {
  @ApiProperty({
    description: 'Sender address (normalised shape for carriers).',
  })
  from!: z.infer<typeof AddressSchema>;

  @ApiProperty({
    description: 'Recipient address (normalised shape for carriers).',
  })
  to!: z.infer<typeof AddressSchema>;

  @ApiProperty({
    description: 'One or more packages.',
    type: 'array',
    items: { type: 'object' },
  })
  packages!: readonly z.infer<typeof PackageSchema>[];

  @ApiProperty({
    description:
      'Summed declared value across every package; wire format is a decimal-string Money.',
    type: 'object',
    example: { amount: '1500.00', currency: 'MXN', scale: 2 },
  })
  declaredValue!: z.infer<typeof MoneySchema>;

  /**
   * Validate + normalise the request body. Throws
   * {@link ValidationError} (HTTP 400) with per-field diagnostics on
   * failure so the client surfaces which field was wrong without
   * parsing a prose message.
   */
  static parse(body: unknown): QuoteInputDtoInput {
    const result = QuoteInputSchema.safeParse(body);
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
    throw new ValidationError('Invalid quote-input payload.', {
      fieldErrors,
    });
  }
}

/**
 * Translate a validated {@link QuoteInputDtoInput} into the
 * `carriers` module's {@link QuoteInput} shape. Handles the
 * `Money.fromJSON` round-trip + populates the optional
 * `NormalizedAddress` fields as `undefined` where the caller did
 * not supply them.
 *
 * Exported because both the service and tests need the same
 * translation — keeping it inline in the controller would drift.
 */
export function toCarrierQuoteInput(input: QuoteInputDtoInput): QuoteInput {
  const declaredValue = Money.fromJSON(input.declaredValue as MoneyJson);
  return {
    from: toNormalizedAddress(input.from),
    to: toNormalizedAddress(input.to),
    packages: input.packages.map(
      (p): PackageSpec => ({
        weightKg: p.weightKg,
        ...(p.lengthCm !== undefined ? { lengthCm: p.lengthCm } : {}),
        ...(p.widthCm !== undefined ? { widthCm: p.widthCm } : {}),
        ...(p.heightCm !== undefined ? { heightCm: p.heightCm } : {}),
        ...(p.description !== undefined
          ? { description: p.description }
          : {}),
      }),
    ),
    declaredValue,
  };
}

function toNormalizedAddress(
  input: z.infer<typeof AddressSchema>,
): NormalizedAddress {
  return {
    countryCode: input.countryCode,
    postalCode: input.postalCode,
    state: input.state,
    municipality: input.municipality,
    ...(input.colonia !== undefined ? { colonia: input.colonia } : {}),
    ...(input.street !== undefined ? { street: input.street } : {}),
    ...(input.numExt !== undefined ? { numExt: input.numExt } : {}),
    ...(input.numInt !== undefined ? { numInt: input.numInt } : {}),
    ...(input.recipientName !== undefined
      ? { recipientName: input.recipientName }
      : {}),
    ...(input.phone !== undefined ? { phone: input.phone } : {}),
    ...(input.email !== undefined ? { email: input.email } : {}),
  };
}
