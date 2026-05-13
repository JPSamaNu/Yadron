/**
 * Public API facade for the frontend (task 10.6).
 *
 * Every feature module imports HTTP helpers through this barrel so the
 * rest of the app is insulated from two concrete concerns:
 *
 *   1. **The hand-written wrapper** (`client.ts`) that owns
 *      cookie-based auth, CSRF double-submit echoing, and the
 *      `ApiError` envelope contract — design §1.7.
 *   2. **The generated typed client** under `./generated/` (produced
 *      by `pnpm generate:client`; see the sibling
 *      `generated/README.md`). The generator runs per developer and
 *      per environment; nothing under `generated/` is committed, so
 *      this facade is what everybody imports at build time.
 *
 * The re-export from `./generated` is intentionally omitted until the
 * first run of the generator materializes the folder — TypeScript
 * would otherwise fail `typecheck` on a fresh clone. Once the typed
 * client exists, uncomment the line below (it's the single line a
 * developer touches after their first `generate:client` run):
 *
 *     // export * from './generated';
 *
 * Design refs: §1.21, §4.3. Requirement refs: 29.1, 29.2.
 */

export {
  ApiError,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  api,
  readCookie,
  request,
} from './client';
export type { RequestOptions } from './client';

export {
  handleApiError,
  mapErrorCodeToI18nKey,
} from './error-handler';
export type { ErrorHandlerOptions } from './error-handler';
