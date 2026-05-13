/**
 * Canonical BullMQ queue names (task 5.2).
 *
 * Design §1.14 enumerates the six async workstreams the backend exposes:
 *   - `outbox`        — drains `outbox_event` rows produced by the
 *                       transactional outbox pattern (design §3.5).
 *   - `carrier`       — carrier adapter calls (label purchase, rate
 *                       negotiation). Requirement 10.4 requires each
 *                       carrier operation to run on a dedicated worker
 *                       so one slow paquetería never starves another.
 *   - `cfdi`          — CFDI timbrado through the PAC. Requirement 11.3
 *                       requires timbrado retries + idempotency on a
 *                       background worker, not inline on the HTTP path.
 *   - `notifications` — email / SMS dispatch (verification emails,
 *                       invitations, password resets).
 *   - `tracking`      — scheduled polling of carriers without webhooks
 *                       (design §1.14, requirement 14.2 — event
 *                       normalization happens on this worker).
 *   - `shopify`       — Shopify orders + fulfillment sync (design §1.14).
 *
 * Requirement 24.3 — jobs must be idempotent and retried with
 * exponential backoff. Naming lives here (rather than inlined at
 * registration sites) so every producer / consumer reaches for the same
 * string and the set can be exhaustively typed by `QueueName`.
 *
 * Kept as a plain frozen object rather than a TypeScript `enum`:
 *   - Enums inflate the compiled JS with runtime lookup tables we don't
 *     need — these are plain string constants.
 *   - Object literals are friendlier to `as const` narrowing, which is
 *     what `QueueName` below depends on to stay exhaustive.
 *
 * The exported `QUEUE_NAME_LIST` is the single source of truth the
 * module loops over when calling `BullModule.registerQueue(...)`; any
 * new queue lands by adding one key here and one entry in that list.
 */

export const QueueNames = Object.freeze({
  OUTBOX: 'outbox',
  CARRIER: 'carrier',
  CFDI: 'cfdi',
  NOTIFICATIONS: 'notifications',
  TRACKING: 'tracking',
  SHOPIFY: 'shopify',
} as const);

/**
 * Union of the six canonical queue names. Use this in producer /
 * consumer type signatures so a typo (`'carrer'`) fails the build.
 */
export type QueueName = (typeof QueueNames)[keyof typeof QueueNames];

/**
 * Ordered list of every queue the API registers at boot. Exposed so the
 * `QueueModule` wiring and any future introspection (health probes,
 * ops dashboards) reach for a single array rather than re-deriving the
 * set from `Object.values(QueueNames)` at every call site.
 */
export const QUEUE_NAME_LIST: readonly QueueName[] = Object.freeze([
  QueueNames.OUTBOX,
  QueueNames.CARRIER,
  QueueNames.CFDI,
  QueueNames.NOTIFICATIONS,
  QueueNames.TRACKING,
  QueueNames.SHOPIFY,
]);
