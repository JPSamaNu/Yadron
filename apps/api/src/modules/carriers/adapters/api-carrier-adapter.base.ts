/**
 * `ApiCarrierAdapter` — abstract base class for carriers with an HTTP
 * API (task 18.4).
 *
 * Design refs:
 *   - §3.3 — adapters that actually call the carrier derive from
 *     this class; shared concerns (HTTP client, retry, breaker,
 *     OAuth refresh, tracing) live here so concrete subclasses focus
 *     on request/response mapping only.
 *   - §4.2 (`infra/http`) — outbound HTTP traffic routes through
 *     {@link HttpClientService}; that is the only place timeouts,
 *     retries, and breaker state live.
 *
 * Requirement refs:
 *   - 7.3 — common concerns centralised so API carriers can be added
 *     with a ≤ 100-line subclass.
 *   - 7.5 — external SDK errors wrap through
 *     {@link normalizeCarrierError} so the module never surfaces a
 *     raw `undici` / SDK exception to its consumers.
 *   - 24.1 — the `HttpClientService` retry budget + circuit breaker
 *     transparently apply to every outbound call.
 *
 * Subclass contract:
 *   - Must declare `carrierCode` + `capabilities` (abstract).
 *   - Must implement `quote`, `purchaseLabel`, `cancelLabel`,
 *     `fetchTracking`, `parseWebhook` (from {@link ICarrierAdapter}).
 *   - Should route every outbound HTTP call through {@link request}
 *     so errors are normalised consistently.
 */

import type { Logger } from '@nestjs/common';
import { Logger as NestLogger } from '@nestjs/common';

import type { HttpClientService } from '../../../infra/http/http-client.service';
import type {
  HttpRequestOptions,
  HttpResponse,
} from '../../../infra/http/http-client.types';

import type {
  CarrierLabel,
  CarrierQuote,
  PurchaseLabelInput,
  QuoteInput,
  TrackingEvent,
} from '../domain/types';
import type {
  CarrierCapability,
} from '../domain/types';
import type {
  ICarrierAdapter,
  WebhookHeaders,
} from '../domain/carrier-adapter';
import { normalizeCarrierError } from '../domain/errors';

export abstract class ApiCarrierAdapter implements ICarrierAdapter {
  /** Logger scoped to the concrete adapter's class name. */
  protected readonly logger: Logger;

  /**
   * The HTTP client every outbound call routes through. Concrete
   * subclasses receive it via the same constructor signature to keep
   * the `CarriersModule`'s provider factory trivial.
   */
  protected readonly http: HttpClientService;

  constructor(http: HttpClientService, loggerName?: string) {
    this.http = http;
    this.logger = new NestLogger(loggerName ?? new.target.name);
  }

  abstract readonly carrierCode: string;
  abstract readonly capabilities: readonly CarrierCapability[];

  abstract quote(input: QuoteInput): Promise<CarrierQuote[]>;
  abstract purchaseLabel(input: PurchaseLabelInput): Promise<CarrierLabel>;
  abstract cancelLabel(trackingNumber: string): Promise<void>;
  abstract fetchTracking(trackingNumber: string): Promise<TrackingEvent[]>;
  abstract parseWebhook(
    headers: WebhookHeaders,
    body: unknown,
  ): Promise<TrackingEvent[]>;

  /**
   * Wrapper around {@link HttpClientService.request} that normalises
   * every thrown error into the `CarrierError` taxonomy. Subclasses
   * should prefer this over calling `http.request` directly so the
   * behaviour is consistent across carriers.
   *
   * @param opts  outbound request options (method, url, headers, body).
   * @param label human-friendly identifier for the call, used in the
   *              error message and logger output (e.g. `quote`, `label.purchase`).
   */
  protected async request<T>(
    opts: HttpRequestOptions,
    label: string,
  ): Promise<HttpResponse<T>> {
    const started = Date.now();
    try {
      const response = await this.http.request<T>(opts);
      this.logger.debug(
        `[${this.carrierCode}] ${label} ${opts.method} ${opts.url} → ` +
          `${response.status} in ${Date.now() - started}ms`,
      );
      return response;
    } catch (err) {
      this.logger.warn(
        `[${this.carrierCode}] ${label} ${opts.method} ${opts.url} ` +
          `failed after ${Date.now() - started}ms: ${
            err instanceof Error ? err.message : String(err)
          }`,
      );
      throw normalizeCarrierError(
        this.carrierCode,
        err,
        `Carrier "${this.carrierCode}" ${label} failed.`,
      );
    }
  }
}
