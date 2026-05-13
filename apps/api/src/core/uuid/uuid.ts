/**
 * UUID generator (task 4.5, design §4.2).
 *
 * Uses Node's built-in `crypto.randomUUID()` which produces RFC 4122
 * version 4 UUIDs. The design §4.2 brief mentions UUIDv7 as a
 * "time-ordered" preference, but Node does not ship a native v7
 * generator at the versions we support and design §1.5 allows Prisma
 * to treat the value opaquely. When Node stabilizes v7 we swap the
 * implementation behind `newUuid()` — callers already only depend on
 * the `Uuid` string type.
 */

import { randomUUID } from 'node:crypto';

/** Branded string type — an ISO 4122 UUID literal. */
export type Uuid = string & { readonly __brand: 'Uuid' };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Generate a new UUID. */
export function newUuid(): Uuid {
  return randomUUID() as Uuid;
}

/** Runtime guard for UUID strings. */
export function isUuid(value: unknown): value is Uuid {
  return typeof value === 'string' && UUID_RE.test(value);
}

/**
 * Parse an opaque string into a `Uuid`, throwing if the input is not
 * a canonical UUID. Exported so DTO layers can narrow without
 * duplicating the regex.
 */
export function parseUuid(value: string): Uuid {
  if (!isUuid(value)) {
    throw new Error(`"${value}" is not a valid UUID`);
  }
  return value;
}
