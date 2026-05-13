/**
 * `@fastify/helmet` options builder — OWASP-aligned security headers for
 * every HTTP response.
 *
 * Requirement 23.9 — `Strict-Transport-Security`, `X-Content-Type-Options`,
 * `X-Frame-Options`, `Referrer-Policy`, and a Content-Security-Policy are
 * emitted on every response.
 *
 * Design refs:
 *   - §1.7 — HTTPS-everywhere posture, HSTS required below the apex.
 *   - §8.1 (`security-baseline.md`) — the documented defense-in-depth
 *     posture for the Yadron API.
 *
 * The CSP and HSTS knobs are sourced from `ConfigService` so operators can
 * ship a stricter per-environment CSP through `CSP_DIRECTIVES` without a
 * code change. When `CSP_DIRECTIVES` is unset we ship a hardened default
 * that allows only same-origin content and bans framing outright.
 */

import type { FastifyHelmetOptions } from '@fastify/helmet';

import type { ConfigService } from '../config/config.service';

/**
 * Default Content-Security-Policy applied when the operator has not
 * provided an override via `CSP_DIRECTIVES`. The values are chosen to be
 * the strictest baseline that still lets the Nest app serve JSON from the
 * same origin — every feature that legitimately needs a wider directive
 * (e.g. embedding an iframe for Stripe Elements in `apps/web`) ships its
 * own environment-specific override.
 */
const DEFAULT_CSP_DIRECTIVES: Record<string, string[]> = {
  'default-src': ["'self'"],
  'base-uri': ["'self'"],
  'object-src': ["'none'"],
  'frame-ancestors': ["'none'"],
  'img-src': ["'self'", 'data:'],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'connect-src': ["'self'"],
};

/**
 * Parse a `"directive v1 v2; directive2 v3"` string into the structured
 * directive map `{ directive: ['v1','v2'], directive2: ['v3'] }`.
 *
 * Whitespace is tolerated liberally:
 *   - Empty segments (`"x; ; y"`) are dropped.
 *   - Trailing semicolons are tolerated.
 *   - Multiple whitespace characters between tokens collapse into one.
 *
 * Directives with no values (e.g. `"upgrade-insecure-requests"`) resolve
 * to `[]`, which `@fastify/helmet` accepts verbatim.
 */
export function parseCspString(raw: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const segment of raw.split(';')) {
    const trimmed = segment.trim();
    if (trimmed === '') continue;
    const tokens = trimmed.split(/\s+/).filter((t) => t !== '');
    if (tokens.length === 0) continue;
    const [directive, ...values] = tokens;
    if (directive === undefined) continue;
    out[directive] = values;
  }
  return out;
}

/**
 * Build the helmet options object from the typed `ConfigService`.
 *
 * Returned shape is the standard `@fastify/helmet` configuration. No
 * side-effects — this function is pure so unit tests can assert the
 * resolved option tree without spinning a Fastify instance.
 */
export function buildHelmetOptions(
  configService: ConfigService,
): FastifyHelmetOptions {
  const cspOverride = configService.cspDirectives;

  const contentSecurityPolicy: FastifyHelmetOptions['contentSecurityPolicy'] =
    cspOverride !== undefined && cspOverride.trim() !== ''
      ? {
          // The operator has opted into a fully custom CSP — turn off
          // helmet's built-in defaults so the emitted header matches the
          // override exactly. Missing directives fall back to
          // `default-src`, which is usually what the operator wants.
          useDefaults: false,
          directives: parseCspString(cspOverride),
        }
      : {
          directives: DEFAULT_CSP_DIRECTIVES,
        };

  return {
    contentSecurityPolicy,
    hsts: {
      maxAge: configService.hstsMaxAgeSeconds,
      includeSubDomains: configService.hstsIncludeSubdomains,
      preload: configService.hstsPreload,
    },
    noSniff: true,
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    // COEP breaks common third-party embeds (Stripe Elements, Mercado Pago
    // Checkout). Leave it opt-in rather than blocking those integrations
    // by default — design §1.7 defers COEP to a later hardening task.
    crossOriginEmbedderPolicy: false,
    // `X-XSS-Protection` is a legacy header; modern browsers ignore it.
    // HSTS + noSniff + CSP is the current best practice.
    xssFilter: false,
  };
}
