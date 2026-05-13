/**
 * `Result<T, E>` — discriminated union used in the domain layer when
 * callers want to propagate a typed failure without throwing (design
 * §4.2, task 4.3).
 *
 * Throwing remains the right choice at HTTP boundaries (the global
 * exception filter already catches it). `Result` is for internal
 * service-to-service calls where the failure taxonomy matters and
 * bubbling an `unknown` through a `catch (e)` would lose it.
 */

export type Result<T, E = Error> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

/** Construct a successful result. */
export function ok<T, E = never>(value: T): Result<T, E> {
  return { ok: true, value };
}

/** Construct a failed result. */
export function err<T = never, E = Error>(error: E): Result<T, E> {
  return { ok: false, error };
}

/** True when the result is ok (narrows `value`). */
export function isOk<T, E>(
  r: Result<T, E>,
): r is { ok: true; value: T } {
  return r.ok;
}

/** True when the result is err (narrows `error`). */
export function isErr<T, E>(
  r: Result<T, E>,
): r is { ok: false; error: E } {
  return !r.ok;
}

/**
 * Map the value side of a successful result. If the result is err the
 * error is returned unchanged.
 */
export function map<T, U, E>(
  r: Result<T, E>,
  fn: (value: T) => U,
): Result<U, E> {
  return r.ok ? ok(fn(r.value)) : r;
}

/**
 * Map the error side of a failed result. If the result is ok the
 * value is returned unchanged.
 */
export function mapErr<T, E, F>(
  r: Result<T, E>,
  fn: (error: E) => F,
): Result<T, F> {
  return r.ok ? r : err(fn(r.error));
}

/**
 * Chain another result-producing computation. Short-circuits on the
 * first error.
 */
export function flatMap<T, U, E>(
  r: Result<T, E>,
  fn: (value: T) => Result<U, E>,
): Result<U, E> {
  return r.ok ? fn(r.value) : r;
}

/**
 * Unwrap the value or throw. Prefer `isOk` + narrow when the caller
 * can handle the error; this helper is for test code and boundaries
 * where failure is genuinely exceptional.
 */
export function unwrap<T, E>(r: Result<T, E>): T {
  if (r.ok) return r.value;
  const message =
    r.error instanceof Error ? r.error.message : String(r.error);
  throw new Error(`Result.unwrap() called on an Err: ${message}`);
}

/** Unwrap the value or return a fallback. */
export function unwrapOr<T, E>(r: Result<T, E>, fallback: T): T {
  return r.ok ? r.value : fallback;
}

/** Unwrap the value or lazily compute a fallback from the error. */
export function unwrapOrElse<T, E>(
  r: Result<T, E>,
  fn: (error: E) => T,
): T {
  return r.ok ? r.value : fn(r.error);
}

/**
 * Wrap a throwing function as a `Result`. Useful at the edge of a
 * module when bridging an external API that still throws.
 */
export function fromThrowing<T, E = unknown>(
  fn: () => T,
): Result<T, E> {
  try {
    return ok(fn());
  } catch (e) {
    return err(e as E);
  }
}

/**
 * Async variant of `fromThrowing` — resolves to a Result that is
 * never rejected.
 */
export async function fromPromise<T, E = unknown>(
  promise: Promise<T>,
): Promise<Result<T, E>> {
  try {
    const value = await promise;
    return ok(value);
  } catch (e) {
    return err(e as E);
  }
}
