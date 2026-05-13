/**
 * Outbox module constants (task 7.1).
 *
 * Extracted into its own file so the ESLint `boundaries/no-private`
 * rule does not fight us when callers (e.g. the drainer, integration
 * tests, future consumers of the publisher) need to reference the
 * same numeric ceiling without importing from
 * `./outbox-publisher.service` directly.
 */

/**
 * Hard ceiling on the JSON-serialized size of each outbox event
 * payload. Matches {@link MAX_PAYLOAD_BYTES} in the audit module so
 * operators only have one mental model: a single JSONB column on a
 * high-churn table stays comfortably inside Postgres heap-page
 * locality at 64 KB.
 *
 * Callers that need to ship a larger payload are expected to persist
 * the blob in their module's own storage and publish a reference
 * (id / key / presigned URL) through the outbox instead — that's the
 * pattern design §3.5 documents for large cross-system payloads.
 */
export const MAX_PAYLOAD_BYTES = 64 * 1024;
