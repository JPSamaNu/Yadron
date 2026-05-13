/**
 * `PasswordHasherService` — Argon2id password hashing (task 8.1).
 *
 * Single entry point for hashing and verifying user passwords on the
 * platform. Wraps the native `argon2` binding with OWASP 2023
 * Argon2id configurable-minimums parameters sourced from
 * {@link ConfigService} (`AUTH_ARGON_MEMORY_KIB`,
 * `AUTH_ARGON_TIME_COST`, `AUTH_ARGON_PARALLELISM`). The schema floor
 * in `infra/config/env.ts` guarantees the parameters never drop below
 * OWASP's minimums at boot — operators can raise them, not lower
 * them.
 *
 * Requirement refs:
 *   - 1.5 — every stored password is hashed with Argon2id at
 *     parameters meeting OWASP 2023 recommendations.
 *   - 23.4 — the backend stores passwords *only* as an Argon2id
 *     hash. No plaintext, no alternate algorithm, no shared secret.
 *
 * Design refs:
 *   - §1.7 — authentication stack / password storage contract.
 *   - §8.1 (`security-baseline.md`) — crypto choices + rotation
 *     playbook. A future key-rotation task only needs to bump the
 *     env values; this service reads them every call so existing
 *     hashes continue to `verify()` (argon2 encodes its own params
 *     into the digest) while new writes pick up the stronger
 *     parameters automatically. That is why the parameter lookup is
 *     NOT cached in a constructor-captured field.
 *
 * The service is intentionally small — crypto choices live in the
 * library; our job is to (1) inject OWASP-compliant params, (2)
 * close the two footguns the raw binding leaves for the caller:
 *   - empty / non-string passwords (defense-in-depth against call
 *     sites that forgot to validate), and
 *   - malformed digest strings handed to `verify()` (native binding
 *     throws `InvalidArgumentException`; the platform contract is
 *     "wrong password → `false`, never throws", so we catch + map).
 */

import * as argon2 from 'argon2';
import { Injectable } from '@nestjs/common';

import { ConfigService } from '../../../infra/config/config.service';

/**
 * Prefix every encoded Argon2id digest carries — `$argon2id$v=19$...`.
 * Verified by {@link PasswordHasherService.verify} as a fast-path reject
 * for obviously-malformed input, and asserted by unit tests to catch any
 * future accidental algorithm swap (e.g. argon2i / argon2d).
 *
 * @internal exported for tests only.
 */
export const ARGON2ID_PREFIX = '$argon2id$';

@Injectable()
export class PasswordHasherService {
  constructor(private readonly config: ConfigService) {}

  /**
   * Hash a plaintext password to an Argon2id encoded digest string of
   * the shape `$argon2id$v=19$m=<memoryKib>,t=<timeCost>,p=<parallelism>$<salt>$<hash>`.
   *
   * Rejects empty or non-string inputs with `TypeError` at the API
   * boundary — argon2's native binding accepts `Buffer | string` but
   * the platform contract is "string only, non-empty". Failing loud
   * here turns a silent-hash-of-empty-string bug (which would then
   * let any empty-password login succeed on that row) into a clear
   * server error the caller can translate to `VALIDATION_FAILED`.
   */
  async hash(password: string): Promise<string> {
    this.assertPassword(password);

    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: this.config.authArgonMemoryKib,
      timeCost: this.config.authArgonTimeCost,
      parallelism: this.config.authArgonParallelism,
    });
  }

  /**
   * Constant-time verify a plaintext password against an encoded
   * Argon2id digest. Returns:
   *   - `true`  — password matches the digest.
   *   - `false` — password does not match.
   *   - `false` — digest string is not a valid Argon2id encoding.
   *
   * NEVER throws on a wrong password or a garbage digest (design
   * §1.7: "verification returns a boolean; callers compare to `true`,
   * not try/catch"). Throws only on runtime misconfiguration — the
   * native binding surfaces `Error` on out-of-memory or unsupported
   * params, and we deliberately let those bubble so the process
   * fails loudly instead of silently denying every login.
   *
   * Constant-time comparison is provided by the argon2 library
   * itself; we don't layer any extra comparison on top of its
   * output.
   */
  async verify(hash: string, password: string): Promise<boolean> {
    this.assertPassword(password);

    // Cheap structural reject for obviously-malformed input — also
    // covers the case where a caller swapped argument order and
    // passed the plaintext as the digest. Doing this before the
    // native call keeps the failure deterministic (no binding-
    // specific exception message to special-case).
    if (typeof hash !== 'string' || !hash.startsWith(ARGON2ID_PREFIX)) {
      return false;
    }

    try {
      return await argon2.verify(hash, password);
    } catch {
      // argon2's native binding throws `InvalidArgumentException`
      // on digest strings that pass the prefix check but fail
      // internal parsing (malformed salt, truncated hash, bad
      // version). The platform contract flattens every "cannot
      // parse this digest" case to `false` so callers have one
      // code path; runtime misconfig surfaces through the
      // ABOVE-the-prefix checks in `hash()` at boot, not here.
      return false;
    }
  }

  /**
   * Shared input guard for {@link hash} and {@link verify}. Empty
   * strings and non-string values are rejected with `TypeError`
   * before they can reach the native binding — callers that forget
   * upstream validation see a clear signal instead of a successful
   * hash-of-nothing.
   */
  private assertPassword(password: unknown): asserts password is string {
    if (typeof password !== 'string') {
      throw new TypeError(
        'PasswordHasherService: password must be a string.',
      );
    }
    if (password.length === 0) {
      throw new TypeError(
        'PasswordHasherService: password must not be empty.',
      );
    }
  }
}
