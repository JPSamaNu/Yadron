/**
 * Topic → BullMQ queue routing (task 7.2).
 *
 * The drainer maps every outbox topic to exactly one queue so the
 * downstream worker pool is deterministic. Topics use a dotted
 * namespace (`shipment.requested_label`, `cfdi.timbrado.requested`,
 * `tracking.updated`, ...). The routing is keyed on the FIRST segment
 * so a new sub-event under an existing namespace (e.g.
 * `shipment.compensation.requested`) ships to the right queue
 * automatically without editing this table.
 *
 * Anything that doesn't match a known prefix falls through to the
 * `outbox` self-queue — the fallback is a log-and-shelve path, not a
 * silent drop. Feature modules that introduce a new prefix add one
 * entry here and the rest of the drainer picks it up for free.
 *
 * Design refs: §3.5 (outbox → queue topology), §1.14 (queue set).
 */

import { QueueNames, type QueueName } from '../infra/queue/queue-names';

/**
 * Table-driven prefix → queue mapping. First match wins. Ordered
 * most-specific first so future nested namespaces (e.g.
 * `shipment.compensation`) can land as a narrower entry without
 * re-ordering the rest of the table.
 */
const TOPIC_ROUTES: readonly { readonly prefix: string; readonly queue: QueueName }[] = [
  { prefix: 'shipment', queue: QueueNames.CARRIER },
  { prefix: 'carrier', queue: QueueNames.CARRIER },
  { prefix: 'cfdi', queue: QueueNames.CFDI },
  { prefix: 'notification', queue: QueueNames.NOTIFICATIONS },
  { prefix: 'tracking', queue: QueueNames.TRACKING },
  { prefix: 'shopify', queue: QueueNames.SHOPIFY },
  // Balance / payment events also land on the CARRIER queue for now —
  // the shipment worker is the only consumer that reacts to them in
  // Phase 0 (balance credit on `payment.succeeded` in Phase 3 will
  // move them to a dedicated queue). Explicit entry so routing is
  // never silently wrong.
  { prefix: 'payment', queue: QueueNames.CARRIER },
  { prefix: 'balance', queue: QueueNames.CARRIER },
];

/**
 * Resolve the queue a given topic ships to. Returns
 * `QueueNames.OUTBOX` (self-queue) when no prefix matches — the
 * drainer's fallback path writes a poison log and leaves the row
 * unpublished so operators can decide what to do.
 */
export function resolveQueueForTopic(topic: string): QueueName {
  const firstSegment = topic.split('.', 1)[0] ?? '';
  for (const route of TOPIC_ROUTES) {
    if (firstSegment === route.prefix) return route.queue;
  }
  return QueueNames.OUTBOX;
}
