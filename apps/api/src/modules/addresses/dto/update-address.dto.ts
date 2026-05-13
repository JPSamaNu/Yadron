/**
 * `UpdateAddressDto` — request shape for `PATCH /addresses/:id`
 * (task 17.1).
 *
 * PATCH semantics: every field is optional. Nullable fields accept
 * `null` to explicitly clear. Validation mirrors
 * {@link CreateAddressDto} but without required-field enforcement.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

/** Parsed `PATCH /addresses/:id` payload. */
export interface UpdateAddressDtoInput {
  name?: string | undefined;
  recipientName?: string | undefined;
  companyName?: string | null | undefined;
  phone?: string | undefined;
  email?: string | null | undefined;
  street?: string | undefined;
  numExt?: string | undefined;
  numInt?: string | null | undefined;
  colonia?: string | undefined;
  municipality?: string | undefined;
  state?: string | undefined;
  postalCode?: string | undefined;
  countryCode?: string | undefined;
  notes?: string | null | undefined;
  isDefault?: boolean | undefined;
}

const POSTAL_CODE_RE = /^[A-Z0-9][A-Z0-9\- ]{2,9}$/i;
const PHONE_RE = /^[\d+()\-.\s]{8,20}$/;

export const UpdateAddressSchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    recipientName: z.string().trim().min(1).max(255).optional(),
    companyName: z.string().trim().max(255).nullable().optional(),
    phone: z.string().trim().regex(PHONE_RE).optional(),
    email: z.string().trim().email().max(320).nullable().optional(),
    street: z.string().trim().min(1).max(255).optional(),
    numExt: z.string().trim().min(1).max(32).optional(),
    numInt: z.string().trim().max(32).nullable().optional(),
    colonia: z.string().trim().max(255).optional(),
    municipality: z.string().trim().max(255).optional(),
    state: z.string().trim().max(64).optional(),
    postalCode: z.string().trim().regex(POSTAL_CODE_RE).optional(),
    countryCode: z
      .string()
      .trim()
      .length(2)
      .transform((v) => v.toUpperCase())
      .optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    isDefault: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'patch must include at least one field',
  });

export class UpdateAddressDto implements UpdateAddressDtoInput {
  @ApiProperty({ required: false }) name?: string;
  @ApiProperty({ required: false }) recipientName?: string;
  @ApiProperty({ required: false, nullable: true }) companyName?: string | null;
  @ApiProperty({ required: false }) phone?: string;
  @ApiProperty({ required: false, nullable: true }) email?: string | null;
  @ApiProperty({ required: false }) street?: string;
  @ApiProperty({ required: false }) numExt?: string;
  @ApiProperty({ required: false, nullable: true }) numInt?: string | null;
  @ApiProperty({ required: false }) colonia?: string;
  @ApiProperty({ required: false }) municipality?: string;
  @ApiProperty({ required: false }) state?: string;
  @ApiProperty({ required: false }) postalCode?: string;
  @ApiProperty({ required: false }) countryCode?: string;
  @ApiProperty({ required: false, nullable: true }) notes?: string | null;
  @ApiProperty({ required: false }) isDefault?: boolean;

  static parse(body: unknown): UpdateAddressDtoInput {
    const result = UpdateAddressSchema.safeParse(body);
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
    throw new ValidationError('Invalid update-address payload.', {
      fieldErrors,
    });
  }
}
