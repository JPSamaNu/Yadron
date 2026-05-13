/**
 * Unit tests for {@link PasswordHasherService} (task 8.1).
 *
 * Covers the contract surfaced in `CONTRACT.md` and the acceptance
 * criteria attached to this task:
 *   - 1.5 — every stored password is hashed with Argon2id at OWASP
 *     2023 parameters (verified by asserting the digest prefix plus
 *     the embedded `m=/t=/p=` params match what `ConfigService`
 *     surfaces).
 *   - 23.4 — passwords are stored *only* as Argon2id hashes
 *     (asserted by verifying the digest emits the canonical
 *     `$argon2id$` prefix).
 *
 * Tests run against the real argon2 binding. OWASP-floor parameters
 * (64 MiB / 3 iterations / 1 lane) take ~100 ms per `hash()` call on
 * typical dev hardware; we use them for one round-trip assertion and
 * deliberately drop `memoryCost` to argon2's own `limits.memoryCost.min`
 * (currently 8 KiB) for the rest of the suite so the spec stays
 * under 1 s end-to-end. The floor-validated behaviour is still
 * covered by the "reads params from ConfigService" test.
 */

import * as argon2 from 'argon2';
import { beforeEach, describe, expect, it } from 'vitest';

import { ConfigService } from '../../../infra/config/config.service';
import { loadEnv } from '../../../infra/config/env';
import {
  ARGON2ID_PREFIX,
  PasswordHasherService,
} from '../services/password-hasher.service';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Build a `PasswordHasherService` backed by a stub `ConfigService`
 * that returns the requested Argon2id parameters. Used by tests that
 * want fast (below-OWASP) parameters; the one test that exercises
 * the OWASP floor builds its own service from real env defaults.
 */
function makeFastService(
  memoryKib = argon2.limits.memoryCost.min,
  timeCost = 2,
  parallelism = 1,
): PasswordHasherService {
  const stubConfig = {
    authArgonMemoryKib: memoryKib,
    authArgonTimeCost: timeCost,
    authArgonParallelism: parallelism,
  } as unknown as ConfigService;
  return new PasswordHasherService(stubConfig);
}

// ---------------------------------------------------------------------------
// Round-trip + digest shape
// ---------------------------------------------------------------------------

describe('PasswordHasherService#hash + #verify — round-trip', () => {
  let service: PasswordHasherService;

  beforeEach(() => {
    service = makeFastService();
  });

  it('hashes and verifies the same password successfully', async () => {
    const digest = await service.hash('correct horse battery staple');

    expect(digest).toMatch(/^\$argon2id\$/);
    expect(await service.verify(digest, 'correct horse battery staple')).toBe(
      true,
    );
  });

  it('returns false when verifying a different password against the same digest', async () => {
    const digest = await service.hash('right-password');

    expect(await service.verify(digest, 'wrong-password')).toBe(false);
  });

  it('emits the canonical $argon2id$ prefix (requirement 23.4)', async () => {
    const digest = await service.hash('whatever');

    expect(digest.startsWith(ARGON2ID_PREFIX)).toBe(true);
    // Belt-and-suspenders: ensure we did NOT accidentally pick
    // argon2i or argon2d. Those variants would start with
    // `$argon2i$` / `$argon2d$` respectively.
    expect(digest.startsWith('$argon2i$')).toBe(false);
    expect(digest.startsWith('$argon2d$')).toBe(false);
  });

  it('produces a different digest each time for the same password (random salt)', async () => {
    const a = await service.hash('same-password');
    const b = await service.hash('same-password');

    expect(a).not.toBe(b);
    expect(await service.verify(a, 'same-password')).toBe(true);
    expect(await service.verify(b, 'same-password')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// ConfigService wiring — requirement 23.6 (no direct process.env)
// ---------------------------------------------------------------------------

describe('PasswordHasherService — ConfigService wiring', () => {
  it('reads memory/time/parallelism from ConfigService, not process.env', async () => {
    // Override only the values that affect observable digest params.
    const service = makeFastService(
      /* memoryKib */ 16384,
      /* timeCost */ 4,
      /* parallelism */ 2,
    );

    const digest = await service.hash('params-probe');

    // argon2 encodes params into the digest: `m=<kib>,t=<iters>,p=<lanes>`.
    expect(digest).toMatch(/\$m=16384,t=4,p=2\$/);
  });

  it('uses OWASP-floor defaults when ConfigService loads an empty env', async () => {
    // Real ConfigService construction — no stubs — to verify the
    // schema defaults in `env.ts` line up with OWASP 2023's
    // Argon2id configurable minimums.
    const config = new ConfigService(loadEnv({}));
    expect(config.authArgonMemoryKib).toBe(65536);
    expect(config.authArgonTimeCost).toBe(3);
    expect(config.authArgonParallelism).toBe(1);

    const service = new PasswordHasherService(config);
    const digest = await service.hash('default-params-probe');

    // Every production hash carries m=65536,t=3,p=1 or stronger.
    expect(digest).toMatch(/\$m=65536,t=3,p=1\$/);
    expect(await service.verify(digest, 'default-params-probe')).toBe(true);
  }, /* timeout */ 20000);
});

// ---------------------------------------------------------------------------
// Malformed digest handling — verify() must never throw on bad input
// ---------------------------------------------------------------------------

describe('PasswordHasherService#verify — malformed digest handling', () => {
  let service: PasswordHasherService;

  beforeEach(() => {
    service = makeFastService();
  });

  it('returns false (not throws) when the digest is empty', async () => {
    expect(await service.verify('', 'password')).toBe(false);
  });

  it('returns false when the digest lacks the $argon2id$ prefix', async () => {
    expect(
      await service.verify(
        '$2b$12$abcdefghijklmnopqrstuvwxyzABCDEFGH0123456789abcd',
        'password',
      ),
    ).toBe(false);
  });

  it('returns false when the digest has the prefix but garbage body', async () => {
    expect(
      await service.verify(
        '$argon2id$not-a-valid-digest-body',
        'password',
      ),
    ).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Password input guards
// ---------------------------------------------------------------------------

describe('PasswordHasherService — input guards', () => {
  let service: PasswordHasherService;

  beforeEach(() => {
    service = makeFastService();
  });

  it('rejects an empty password on hash() with TypeError', async () => {
    await expect(service.hash('')).rejects.toBeInstanceOf(TypeError);
  });

  it('rejects a non-string password on hash() with TypeError', async () => {
    // Cast-through-unknown so the test expresses the runtime guard
    // without the compiler rejecting the invalid call upstream.
    const notAString = 12345 as unknown as string;
    await expect(service.hash(notAString)).rejects.toBeInstanceOf(TypeError);
  });

  it('rejects an empty password on verify() with TypeError', async () => {
    const digest = await service.hash('real-password');
    await expect(service.verify(digest, '')).rejects.toBeInstanceOf(TypeError);
  });

  it('rejects a non-string password on verify() with TypeError', async () => {
    const digest = await service.hash('real-password');
    const notAString = null as unknown as string;
    await expect(service.verify(digest, notAString)).rejects.toBeInstanceOf(
      TypeError,
    );
  });
});
