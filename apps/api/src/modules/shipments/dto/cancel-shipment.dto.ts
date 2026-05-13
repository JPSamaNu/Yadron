/**
 * `CancelShipmentDto` — request shape for `POST /shipments/:id/cancel`
 * (task 21.7 / 21.8).
 *
 * Requirement refs:
 *   - 10.6 — cancellation is only available while the shipment's
 *     FSM allows it; the body simply carries an optional `reason`
 *     operators can type in.
 *   - 17.1 — the reason lands on the `shipment.cancelled` audit
 *     entry so reviewers can see why an operator voided a label.
 *
 * The DTO is deliberately tiny because the shipment id comes from
 * the URL (`:id`) and the FSM + audit policy are service-level
 * concerns. An absent body is legal; the zod schema coerces it
 * into the empty-object shape so the service sees a stable record.
 */

import { ApiProperty } from '@nestjs/swagger';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

/** Parsed `POST /shipments/:id/cancel` payload. */
export interface CancelShipmentDtoInput {
  reason?: string | undefined;
}

export const CancelShipmentSchema = z.object({
  reason: z.string().trim().max(2000).optional(),
});

export class CancelShipmentDto implements CancelShipmentDtoInput {
  @ApiProperty({ required: false, maxLength: 2000 })
  reason?: string;

  /**
   * Parse + validate a raw request body. Accepts `null` /
   * `undefined` / `{}` as the "no reason supplied" shape — the
   * controller still calls `parse` so the wire contract is
   * uniform across every mutating endpoint.
   */
  static parse(body: unknown): CancelShipmentDtoInput {
    const raw = body === null || body === undefined ? {} : body;
    const result = CancelShipmentSchema.safeParse(raw);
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
    throw new ValidationError('Invalid cancel-shipment payload.', {
      fieldErrors,
    });
  }
}
