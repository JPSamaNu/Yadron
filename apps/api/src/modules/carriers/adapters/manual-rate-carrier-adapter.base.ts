/**
 * `ManualRateCarrierAdapter` — abstract base for paqueterías that do
 * not expose an API (task 18.5).
 *
 * Design refs:
 *   - §3.3 — "manual-rate adapter" reads rates from a local table,
 *     stores intent via the {@link IManualLabelQueue} port, and
 *     returns a placeholder `MANUAL-<shipmentId>` tracking number.
 *     A human (or a BullMQ worker in Phase 2) generates / prints
 *     the actual label out-of-band.
 *
 * Requirement refs:
 *   - 7.3 — uniform adapter interface: the rest of the platform sees
 *     a quote / purchase surface identical to API carriers.
 *   - 7.4 — MVP ships a `yadron-internal` manual adapter for
 *     testing.
 *
 * Subclass contract:
 *   - Declare `carrierCode`, `rateCardId`, and implement
 *     {@link resolveZones} to turn a `(from, to)` pair into the
 *     `(fromZone, toZone)` labels the rate card keys on.
 *   - The base class handles rate-row lookup, manual-queue
 *     enqueuing, placeholder label generation, and the "carrier
 *     does not support cancel / track / webhook" default responses.
 */

import { Logger } from '@nestjs/common';

import { Money } from '../../../core/money/money';

import {
  CarrierErrorCode,
  CarrierError,
  CarrierRateNotFoundError,
  CarrierServiceUnavailableError,
} from '../domain/errors';
import type {
  CarrierLabel,
  CarrierQuote,
  NormalizedAddress,
  PurchaseLabelInput,
  QuoteInput,
  TrackingEvent,
} from '../domain/types';
import { CarrierCapability, totalWeightKg } from '../domain/types';
import type {
  ICarrierAdapter,
  WebhookHeaders,
} from '../domain/carrier-adapter';

import type { CarrierRateRowRepository } from '../repositories/carrier-rate-row.repository';
import type { IManualLabelQueue } from './manual-label-queue.port';

/** Pair of `(fromZone, toZone)` labels the rate card keys on. */
export interface ZonePair {
  readonly fromZone: string;
  readonly toZone: string;
}

/** Service codes the manual adapter advertises. */
export const MANUAL_DEFAULT_SERVICE_CODE = 'default';
export const MANUAL_DEFAULT_SERVICE_NAME = 'Estándar';

/**
 * Default transit window manual adapters surface when they have no
 * carrier-specific SLA. Wide on purpose — the operator reconciles
 * the actual delivery once pickup happens.
 */
const DEFAULT_TRANSIT_DAYS = { min: 2, max: 5 } as const;

export abstract class ManualRateCarrierAdapter implements ICarrierAdapter {
  protected readonly logger: Logger;

  /**
   * Capabilities every manual adapter advertises. Explicitly excludes
   * `TRACK`, `CANCEL`, and `WEBHOOK` so the registry's capability
   * filters do not route those requests here.
   */
  readonly capabilities: readonly CarrierCapability[] = [
    CarrierCapability.QUOTE,
    CarrierCapability.PURCHASE_LABEL,
  ];

  constructor(
    protected readonly rateRowRepo: CarrierRateRowRepository,
    protected readonly labelQueue: IManualLabelQueue,
    loggerName?: string,
  ) {
    this.logger = new Logger(loggerName ?? new.target.name);
  }

  abstract readonly carrierCode: string;

  /**
   * The rate card this adapter reads from. Concrete subclasses bind
   * this at boot — either hard-coded for MVP testing or looked up at
   * startup via the `CarrierRateCardRepository` (Phase 2+).
   */
  abstract readonly rateCardId: string;

  /**
   * Currency every rate on this card is denominated in. Used to
   * wrap the repository's decimal string into a `Money` value.
   * Scale is fixed at 2 for MVP (MXN/USD/COP); adapters can override
   * if they need a different scale.
   */
  abstract readonly currency: string;
  protected readonly currencyScale: number = 2;

  /**
   * Resolve a `(from, to)` address pair into the `(fromZone, toZone)`
   * labels the rate card keys on. Default implementation returns the
   * state codes verbatim — subclasses override when the carrier
   * operates with its own zone map (e.g. Estafeta's MX-N / MX-C).
   */
  protected resolveZones(
    from: NormalizedAddress,
    to: NormalizedAddress,
  ): ZonePair {
    return { fromZone: from.state, toZone: to.state };
  }

  async quote(input: QuoteInput): Promise<CarrierQuote[]> {
    const { fromZone, toZone } = this.resolveZones(input.from, input.to);
    const weightKg = totalWeightKg(input.packages);
    if (!Number.isFinite(weightKg) || weightKg <= 0) {
      this.logger.debug(
        `[${this.carrierCode}] quote rejected: weight must be positive (got ${weightKg}).`,
      );
      return [];
    }

    const row = await this.rateRowRepo.findMatching({
      rateCardId: this.rateCardId,
      fromCountry: input.from.countryCode,
      fromZone,
      toCountry: input.to.countryCode,
      toZone,
      weightKg,
    });
    if (row === null) {
      this.logger.debug(
        `[${this.carrierCode}] no rate row matches ` +
          `${input.from.countryCode}/${fromZone} → ${input.to.countryCode}/${toZone} ` +
          `at ${weightKg.toFixed(2)} kg.`,
      );
      return [];
    }

    const cost = this.buildCostMoney(row.price, row.minCharge);

    return [
      {
        serviceCode: MANUAL_DEFAULT_SERVICE_CODE,
        serviceName: MANUAL_DEFAULT_SERVICE_NAME,
        cost,
        estimatedTransitDays: { ...DEFAULT_TRANSIT_DAYS },
        meta: {
          rateRowId: row.id,
          weightKg: weightKg.toFixed(2),
          fromZone,
          toZone,
        },
      },
    ];
  }

  async purchaseLabel(input: PurchaseLabelInput): Promise<CarrierLabel> {
    // Quote cross-check: refuse to purchase when the quoted cost is
    // in a currency this adapter does not operate in. This catches a
    // misconfigured rate card before the operator ships a mislabeled
    // package.
    if (input.quotedCost.currency !== this.currency) {
      throw new CarrierError(
        CarrierErrorCode.CARRIER_RATE_NOT_FOUND,
        `Carrier "${this.carrierCode}" rejected a ` +
          `${input.quotedCost.currency} purchase — adapter rates are in ${this.currency}.`,
        { carrierCode: this.carrierCode, expected: this.currency },
      );
    }

    await this.labelQueue.enqueue({
      shipmentId: input.shipmentId,
      carrierCode: this.carrierCode,
      serviceCode: input.serviceCode,
      from: input.from,
      to: input.to,
      packages: input.packages,
      quotedCost: input.quotedCost,
      enqueuedAt: new Date(),
      ...(input.meta !== undefined ? { meta: input.meta } : {}),
    });

    return {
      labelFormat: 'PDF',
      labelBytes: this.renderPlaceholderLabel(input),
      trackingNumber: `MANUAL-${input.shipmentId}`,
      carrierReference: `PENDING-${input.shipmentId}`,
      actualCost: input.quotedCost,
    };
  }

  /**
   * Manual adapters cannot cancel a label — the operator handles
   * cancellation out of band. Throwing
   * {@link CarrierServiceUnavailableError} surfaces this to the
   * shipments workflow which then short-circuits to a manual-path
   * cancellation record.
   */
  async cancelLabel(_trackingNumber: string): Promise<void> {
    throw new CarrierServiceUnavailableError(
      this.carrierCode,
      `Carrier "${this.carrierCode}" does not support automated cancellation; cancel manually.`,
    );
  }

  /** No tracking API behind a manual adapter — always an empty stream. */
  async fetchTracking(_trackingNumber: string): Promise<TrackingEvent[]> {
    return [];
  }

  /** No webhook surface either. */
  async parseWebhook(
    _headers: WebhookHeaders,
    _body: unknown,
  ): Promise<TrackingEvent[]> {
    return [];
  }

  /**
   * Build a `Money` value from the repository's decimal-string price
   * + optional minimum charge. Min-charge wins when the row's price
   * is lower than the floor — a common case in manual rate tables
   * ("up to 1 kg costs a flat $80 but the floor is $100").
   */
  protected buildCostMoney(
    rawPrice: string,
    rawMinCharge: string | null,
  ): Money {
    const priceAmount = parseDecimalToMinorUnits(rawPrice, this.currencyScale);
    let amount = priceAmount;
    if (rawMinCharge !== null) {
      const minChargeAmount = parseDecimalToMinorUnits(
        rawMinCharge,
        this.currencyScale,
      );
      if (minChargeAmount > priceAmount) {
        amount = minChargeAmount;
      }
    }
    return Money.of(amount, this.currency, this.currencyScale);
  }

  /**
   * Render a minimal PDF placeholder for the purchased label. The
   * real label is generated out-of-band; this stub merely keeps the
   * {@link CarrierLabel} contract honest (non-empty `labelBytes`).
   *
   * Subclasses that want to ship a branded placeholder override this
   * method.
   */
  protected renderPlaceholderLabel(input: PurchaseLabelInput): Buffer {
    const header = `%PDF-1.4\n% manual carrier placeholder — do not print\n`;
    const body =
      `Carrier: ${this.carrierCode}\n` +
      `Shipment: ${input.shipmentId}\n` +
      `Service: ${input.serviceCode}\n` +
      `Tracking: MANUAL-${input.shipmentId}\n` +
      `Quoted: ${input.quotedCost.currency} ${input.quotedCost.toJSON().amount}\n`;
    return Buffer.from(header + body, 'utf8');
  }
}

/**
 * Parse a decimal string (as emitted by Prisma's `Decimal`) into a
 * `bigint` of minor units honouring `scale`. Kept local so the
 * manual adapter base does not depend on the Money module's
 * internal parser.
 */
function parseDecimalToMinorUnits(raw: string, scale: number): bigint {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(raw.trim());
  if (!match) {
    throw new CarrierError(
      CarrierErrorCode.CARRIER_RATE_NOT_FOUND,
      `Rate row returned non-decimal price "${raw}".`,
    );
  }
  const sign = match[1] === '-' ? -1n : 1n;
  const whole = match[2] ?? '0';
  const fractionRaw = (match[3] ?? '').slice(0, scale).padEnd(scale, '0');
  const joined = whole + fractionRaw;
  return sign * BigInt(joined);
}

/**
 * Alias exposed for subclass authors that want to derive a rate
 * lookup from a `QuoteInput` directly (e.g. tests). Identical to
 * {@link totalWeightKg}.
 */
export { totalWeightKg as weightOfQuoteInput };
