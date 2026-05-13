/**
 * `IManualLabelQueue` — hexagonal port that receives manual label
 * requests from {@link ManualRateCarrierAdapter} (task 18.5).
 *
 * Design refs:
 *   - §3.3 — "manual-rate carriers" read rates from a local table
 *     and enqueue labelling intents so an operator (or a BullMQ
 *     worker later) picks them up out-of-band.
 *   - §1.8 — cross-subgraph integration goes through explicit
 *     ports; the queue lives behind this port so the MVP can bind
 *     an in-memory implementation while Phase 2 swaps in BullMQ
 *     without touching any adapter.
 *
 * Requirement refs:
 *   - 7.3 — the manual adapter materialises a placeholder label and
 *     records the real work to happen out-of-band.
 *   - 7.4 — the MVP ships a `yadron-internal` manual adapter whose
 *     workflow relies on this queue.
 */

import type { ManualLabelRequest } from '../domain/types';

/**
 * The port itself — a single `enqueue` method. Implementations that
 * need to expose dequeue / ack methods do so on their own surface;
 * this port is the write-only side adapters see.
 */
export interface IManualLabelQueue {
  /**
   * Persist the label request for later operator/worker pickup.
   * Idempotent on `(carrierCode, shipmentId)` — presenting the
   * same pair twice must not duplicate work. Implementations that
   * cannot guarantee idempotency natively are expected to key the
   * de-duplication on those two fields at their storage layer.
   */
  enqueue(request: ManualLabelRequest): Promise<void>;
}

/**
 * Nest DI token for the port. The MVP binds
 * {@link InMemoryManualLabelQueue} from `carriers.module.ts`;
 * Phase 2 rebinds to a BullMQ-backed adapter without touching the
 * manual-rate adapter's call sites.
 */
export const MANUAL_LABEL_QUEUE = Symbol('IManualLabelQueue');

/**
 * Phase-1 in-memory implementation. Keeps every enqueued request
 * in a ring buffer so tests + the backoffice can inspect the
 * current queue depth without a round-trip to Redis / BullMQ.
 *
 * Keyed on `(carrierCode, shipmentId)` for idempotency — presenting
 * the same pair a second time is a no-op that logs a debug line
 * (so a retried outbox drain does not double-enqueue).
 */
import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class InMemoryManualLabelQueue implements IManualLabelQueue {
  private readonly logger = new Logger(InMemoryManualLabelQueue.name);

  /**
   * Map keyed on `<carrierCode>:<shipmentId>` → the request. Using
   * a plain `Map` means tests can snapshot the queue between calls
   * with `new Map(queue.snapshot())`.
   */
  private readonly queue = new Map<string, ManualLabelRequest>();

  async enqueue(request: ManualLabelRequest): Promise<void> {
    const key = `${request.carrierCode}:${request.shipmentId}`;
    if (this.queue.has(key)) {
      this.logger.debug(
        `Manual label request already queued for ${key}; ignoring duplicate.`,
      );
      return;
    }
    this.queue.set(key, request);
    this.logger.log(
      `Enqueued manual label request for ${key} (weight ` +
        `${request.packages
          .reduce((a, p) => a + p.weightKg, 0)
          .toFixed(2)} kg).`,
    );
  }

  /**
   * Read-only view of the current queue. Exposed for tests + the
   * backoffice operator UI that will land with task 18.x follow-ups.
   * Returns a fresh iterable so the caller cannot mutate the
   * backing store.
   */
  snapshot(): readonly ManualLabelRequest[] {
    return Object.freeze([...this.queue.values()]);
  }

  /** Current queue depth. */
  size(): number {
    return this.queue.size;
  }

  /** Remove a request once the operator confirms pickup. */
  ack(carrierCode: string, shipmentId: string): boolean {
    return this.queue.delete(`${carrierCode}:${shipmentId}`);
  }
}
