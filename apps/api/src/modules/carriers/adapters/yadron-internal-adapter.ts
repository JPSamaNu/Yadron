/**
 * `YadronInternalAdapter` — manual-rate MVP carrier (task 18.8).
 *
 * Design refs:
 *   - §3.3 — manual-rate adapters read from a local rate card and
 *     enqueue labelling intents for out-of-band fulfilment.
 *   - §7 Phase 1 — the platform ships with at least one carrier so
 *     quoting + label purchase can be exercised end-to-end; the
 *     internal carrier is that seed.
 *
 * Requirement refs:
 *   - 7.4 — "for carriers without an API, the platform SHALL allow
 *     manual rate tables and generate placeholder labels that an
 *     operator reconciles".
 *   - 15.1 / 15.2 — the adapter reads the active rate card for its
 *     `carrier_catalog` row at boot.
 *
 * Lifecycle:
 *   - At `onModuleInit` the adapter resolves its catalog row +
 *     active rate card from the `CarrierRateCardRepository`. If the
 *     catalog / rate card are not seeded yet (fresh DB, tests
 *     without seed), the adapter stays inert and surfaces empty
 *     quotes; an operator-visible log warning tells the developer
 *     to run `pnpm prisma db seed`.
 */

import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  ManualRateCarrierAdapter,
  type ZonePair,
} from './manual-rate-carrier-adapter.base';
import type { NormalizedAddress } from '../domain/types';
import type { IManualLabelQueue } from './manual-label-queue.port';
import { MANUAL_LABEL_QUEUE } from './manual-label-queue.port';
import { CarrierCatalogRepository } from '../repositories/carrier-catalog.repository';
import { CarrierRateCardRepository } from '../repositories/carrier-rate-card.repository';
import { CarrierRateRowRepository } from '../repositories/carrier-rate-row.repository';

/** Stable carrier code — matches the seed row in `carrier_catalog`. */
export const YADRON_INTERNAL_CODE = 'yadron-internal';

@Injectable()
export class YadronInternalAdapter extends ManualRateCarrierAdapter {
  private readonly adapterLogger = new Logger(YadronInternalAdapter.name);

  readonly carrierCode = YADRON_INTERNAL_CODE;
  readonly currency = 'MXN';

  /**
   * Resolved at `onModuleInit` via the catalog + rate-card
   * repositories. Left empty until the seed has run so tests that
   * boot without a DB still pass the `ICarrierAdapter` contract.
   */
  rateCardId = '';

  constructor(
    rowRepo: CarrierRateRowRepository,
    @Inject(MANUAL_LABEL_QUEUE) labelQueue: IManualLabelQueue,
    private readonly catalogRepo: CarrierCatalogRepository,
    private readonly cardRepo: CarrierRateCardRepository,
  ) {
    super(rowRepo, labelQueue, YadronInternalAdapter.name);
  }

  /**
   * Late-bind the `rateCardId` to the active card at boot. Safe to
   * call again at runtime when the operator publishes a new card;
   * the adapter picks it up on the next quote.
   */
  async onModuleInit(): Promise<void> {
    await this.refreshRateCard();
  }

  /**
   * Re-read the catalog + active rate card. Public so integration
   * tests can rebind the adapter after seeding without bouncing the
   * Nest container.
   */
  async refreshRateCard(at: Date = new Date()): Promise<void> {
    const catalog = await this.catalogRepo.findByCode(this.carrierCode);
    if (catalog === null) {
      this.adapterLogger.warn(
        `carrier_catalog row "${this.carrierCode}" is not seeded; ` +
          `adapter will surface empty quotes until seed runs.`,
      );
      this.rateCardId = '';
      return;
    }
    const card = await this.cardRepo.findActiveAt(catalog.id, at);
    if (card === null) {
      this.adapterLogger.warn(
        `No active rate card for carrier "${this.carrierCode}" at ${at.toISOString()}.`,
      );
      this.rateCardId = '';
      return;
    }
    this.rateCardId = card.id;
    this.adapterLogger.log(
      `Bound adapter "${this.carrierCode}" to rate card "${card.name}" (${card.id}).`,
    );
  }

  /**
   * Zone resolution: MX addresses use the state code verbatim
   * (CDMX / JAL / NL …). Non-MX shipments fall back to the country
   * code so the catalog can host international rows later without
   * breaking the MVP MX flow.
   */
  protected override resolveZones(
    from: NormalizedAddress,
    to: NormalizedAddress,
  ): ZonePair {
    return {
      fromZone: from.countryCode === 'MX' ? from.state : from.countryCode,
      toZone: to.countryCode === 'MX' ? to.state : to.countryCode,
    };
  }
}
