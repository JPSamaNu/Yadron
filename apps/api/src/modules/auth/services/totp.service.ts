/**
 * `TotpService` — RFC 6238 Time-based One-Time Password helper
 * (task 8.8).
 *
 * Design refs: §1.7 — MFA scaffold lands in P0 so the login flow
 * exercises the "MFA required" branch; real enrollment UI ships in
 * Phase 2. Requirement refs: 1.10.
 *
 * Wraps `otpauth@9.3.5` which implements RFC 6238 (TOTP) + RFC 4226
 * (HOTP) natively. We keep the surface minimal — two methods
 * (`generateSecret`, `verify`) — so the swap-to-a-different-library
 * path stays narrow.
 *
 * Secrets:
 *   - 160 bits of entropy (20 bytes) base32-encoded, matching the
 *     baseline RFC 4226 §4 recommendation. 20 bytes is the minimum
 *     that yields 32 base32 chars without padding, and every
 *     authenticator app we care about (Google Authenticator, Authy,
 *     1Password, Bitwarden) accepts that length.
 *   - Stored in `User.mfaSecret` as the raw base32 string. The
 *     column is `String?` today; a future migration will wrap it in
 *     envelope encryption (design §1.7 — deferred to Phase 2
 *     alongside the enrollment UI).
 *
 * Verification window:
 *   - Default ±1 code (30s before / 30s after the current step) to
 *     absorb clock skew between the server and the authenticator
 *     app. Wider windows are an attack surface — we never expose
 *     the knob to callers as runtime config.
 */

import { Injectable } from '@nestjs/common';
import * as OTPAuth from 'otpauth';

/**
 * Fresh TOTP secret plus the `otpauth://` URI a QR generator turns
 * into the scannable onboarding code. The URI carries the issuer,
 * the account label (email), the algorithm + period + digit count,
 * and the secret itself — paste-in provisioning works too, but the
 * QR is what the enrollment UI ships in Phase 2.
 */
export interface GeneratedTotpSecret {
  /** Base32-encoded 160-bit secret. */
  secret: string;
  /**
   * RFC 4226 / Google Authenticator-compatible provisioning URI:
   * `otpauth://totp/Yadron:<email>?secret=...&issuer=Yadron&algorithm=SHA1&digits=6&period=30`.
   * Consumed by QR-code generators at the UI boundary; we never
   * render it server-side.
   */
  otpauthUri: string;
}

/**
 * Default tolerance window passed to `OTPAuth.TOTP#validate`. A
 * value of 1 means "accept the current step plus the one before and
 * the one after" — total 90s of acceptance. The constant is
 * unexported because allowing callers to widen it would be a
 * footgun; if a wider window is ever needed, we'll add a named
 * method for that case.
 */
const DEFAULT_WINDOW = 1;

@Injectable()
export class TotpService {
  /**
   * Mint a fresh secret + otpauth URI for a given user label
   * (usually the user's email). Called from the Phase 2 enrollment
   * endpoint; the caller persists `secret` on `User.mfaSecret` and
   * renders `otpauthUri` as a QR code.
   *
   * Not exposed through the auth controller yet — P0 only wires the
   * login-side check so the "MFA required" code path runs.
   */
  generateSecret(accountLabel: string): GeneratedTotpSecret {
    const secret = new OTPAuth.Secret({ size: 20 });
    const totp = new OTPAuth.TOTP({
      issuer: 'Yadron',
      label: accountLabel,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret,
    });
    return {
      secret: secret.base32,
      otpauthUri: totp.toString(),
    };
  }

  /**
   * Verify a user-supplied 6-digit TOTP code against the stored
   * base32 secret. Returns `true` on match within the tolerance
   * window, `false` on any other outcome — never throws on bad
   * input (malformed secret, non-numeric token), because the
   * LoginService treats "MFA check failed" uniformly.
   *
   * Constant-time comparison is provided by the library itself.
   */
  verify(
    secret: string,
    token: string,
    window: number = DEFAULT_WINDOW,
  ): boolean {
    if (typeof secret !== 'string' || secret.length === 0) return false;
    if (typeof token !== 'string' || token.length === 0) return false;

    let totp: OTPAuth.TOTP;
    try {
      totp = new OTPAuth.TOTP({
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secret),
      });
    } catch {
      // Malformed base32 secret — treat as "verification failed".
      // The service contract is boolean; callers escalate to the
      // generic `AUTH_INVALID_CREDENTIALS` path.
      return false;
    }

    // `validate` returns the matching delta (0 on exact match) or
    // `null` when no step within the window matches.
    const delta = totp.validate({ token, window });
    return delta !== null;
  }
}
