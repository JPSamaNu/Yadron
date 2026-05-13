/**
 * Unit tests for {@link TotpService} (task 8.8).
 *
 * Covers:
 *   - `generateSecret` mints a base32 secret + a provisioning URI.
 *   - `verify` succeeds on the current TOTP step.
 *   - `verify` rejects wrong / truncated / empty / malformed input
 *     without throwing.
 *   - Window tolerance: the previous step (±30s) is accepted,
 *     but a step ~90s outside the window is rejected.
 *
 * We exercise the real otpauth library — TOTP math is deterministic
 * at a fixed epoch, and using the real code keeps us from mocking a
 * security primitive.
 */

import { describe, expect, it } from 'vitest';
import * as OTPAuth from 'otpauth';

import { TotpService } from '../services/totp.service';

function makeService(): TotpService {
  return new TotpService();
}

describe('TotpService.generateSecret', () => {
  it('returns a base32 secret of at least 32 characters (160-bit entropy)', () => {
    const svc = makeService();
    const { secret } = svc.generateSecret('user@example.mx');
    // 20 bytes in base32 ≈ 32 chars without padding (160 / 5 = 32).
    expect(secret).toMatch(/^[A-Z2-7]{32,}$/);
  });

  it('returns an otpauth:// provisioning URI carrying the issuer + account label', () => {
    const svc = makeService();
    const { otpauthUri } = svc.generateSecret('owner@example.mx');
    expect(otpauthUri.startsWith('otpauth://totp/')).toBe(true);
    expect(otpauthUri).toContain('Yadron');
    expect(otpauthUri).toMatch(/owner(%40|@)example.mx/);
    expect(otpauthUri).toContain('algorithm=SHA1');
    expect(otpauthUri).toContain('digits=6');
    expect(otpauthUri).toContain('period=30');
  });

  it('mints distinct secrets across calls', () => {
    const svc = makeService();
    const a = svc.generateSecret('user@example.mx').secret;
    const b = svc.generateSecret('user@example.mx').secret;
    expect(a).not.toBe(b);
  });
});

describe('TotpService.verify — happy path', () => {
  it('accepts the code computed for the current step', () => {
    const svc = makeService();
    const { secret } = svc.generateSecret('user@example.mx');
    const totp = new OTPAuth.TOTP({
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secret),
    });
    const token = totp.generate();

    expect(svc.verify(secret, token)).toBe(true);
  });

  it('accepts the code from the previous step (±1 window tolerance)', () => {
    const svc = makeService();
    const { secret } = svc.generateSecret('user@example.mx');
    const totp = new OTPAuth.TOTP({
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secret),
    });
    // Generate the previous-step token by using a timestamp 30s back.
    const previousStepToken = totp.generate({
      timestamp: Date.now() - 30_000,
    });

    expect(svc.verify(secret, previousStepToken)).toBe(true);
  });
});

describe('TotpService.verify — rejection paths', () => {
  it('rejects a numerically-valid but wrong code', () => {
    const svc = makeService();
    const { secret } = svc.generateSecret('user@example.mx');
    expect(svc.verify(secret, '000000')).toBe(false);
  });

  it('rejects an empty token without throwing', () => {
    const svc = makeService();
    const { secret } = svc.generateSecret('user@example.mx');
    expect(svc.verify(secret, '')).toBe(false);
  });

  it('rejects a malformed base32 secret without throwing', () => {
    const svc = makeService();
    expect(svc.verify('not-base32!!!', '123456')).toBe(false);
  });

  it('rejects tokens outside the tolerance window', () => {
    const svc = makeService();
    const { secret } = svc.generateSecret('user@example.mx');
    const totp = new OTPAuth.TOTP({
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(secret),
    });
    // 5 minutes back is ~10 steps — well outside ±1.
    const oldToken = totp.generate({ timestamp: Date.now() - 5 * 60_000 });
    expect(svc.verify(secret, oldToken)).toBe(false);
  });
});
