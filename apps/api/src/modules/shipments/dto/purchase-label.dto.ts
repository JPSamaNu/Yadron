/**
 * `PurchaseLabelDto` — request shape for `POST /shipments`
 * (task 21.8).
 *
 * Validation lives in a zod schema, matching the existing
 * `CreateAddressDto` / `QuoteInputDto` pattern — zod is the
 * platform's validation library of record.
 *
 * Requirement refs:
 *   - 10.2 — the label-purchase flow is driven by a `QuoteOption`
 *     id; the caller never re-submits the lane, only references
 *     the option they picked from the quote response.
 *   - 29.5 — every external input is validated at the controller
 *     layer via zod; invalid bodies surface as `ValidationError`
 *     (HTTP 400) before the service is reached.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

/** Parsed `POST /shipments` payload. */
export interface PurchaseLabelDtoInput {
  quoteOptionId: string;
}

export const PurchaseLabelSchema = z.object({
  quoteOptionId: z
    .string({ required_error: 'quoteOptionId is required' })
    .trim()
    .uuid('quoteOptionId must be a valid UUID'),
});

export class PurchaseLabelDto implements PurchaseLabelDtoInput {
  @ApiProperty({
    description: 'Id of the QuoteOption the caller is materialising.',
    format: 'uuid',
  })
  quoteOptionId!: string;

  /**
   * Parse + validate a raw request body. Throws
   * {@link ValidationError} (HTTP 400) on failure so the HTTP
   * filter emits the standard `ApiError` envelope.
   */
  static parse(body: unknown): PurchaseLabelDtoInput {
    const result = PurchaseLabelSchema.safeParse(body);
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
    throw new ValidationError('Invalid purchase-label payload.', {
      fieldErrors,
    });
  }
}
