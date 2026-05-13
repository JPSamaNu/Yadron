/**
 * `CarrierRateCardService` — orchestration surface for rate cards +
 * rate rows (task 18.7).
 *
 * Design refs:
 *   - §3.3 — the manual adapter reads rate rows; the API adapters
 *     do not. This service exposes the CRUD surface the backoffice
 *     consumes.
 *   - §2.1 — rate cards are validity-bounded; overlapping cards
 *     surface here as {@link RateCardOverlapError}.
 *
 * Requirement refs:
 *   - 15.1 — rate cards are CRUDable.
 *   - 15.2 — `findActiveAt` picks the point-in-time card.
 *   - 15.3 — overlap detection prevents two active cards from
 *     colliding on the same window.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';

import type {
  CarrierRateCardRow,
  CarrierRateCardUpsertInput,
  CarrierRateRowEntry,
  CarrierRateRowInsertInput,
  RateRowLookupFilter,
} from '../domain/carrier-catalog-types';
import { CarrierRateCardRepository } from '../repositories/carrier-rate-card.repository';
import { CarrierRateRowRepository } from '../repositories/carrier-rate-row.repository';

/**
 * Surfaced when a rate-card create / update would overlap an
 * existing active card for the same carrier. HTTP 409 matches the
 * semantic — the request conflicts with the current state.
 */
export class RateCardOverlapError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.CONFLICT;
  readonly httpStatus = 409;
}

@Injectable()
export class CarrierRateCardService {
  constructor(
    private readonly cardRepo: CarrierRateCardRepository,
    private readonly rowRepo: CarrierRateRowRepository,
  ) {}

  // ---- Rate-card CRUD -----------------------------------------------------

  findCard(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateCardRow | null> {
    return this.cardRepo.findById(id, tx);
  }

  listCards(
    carrierCatalogId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly CarrierRateCardRow[]> {
    return this.cardRepo.listByCarrier(carrierCatalogId, tx);
  }

  findActiveAt(
    carrierCatalogId: string,
    at: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateCardRow | null> {
    return this.cardRepo.findActiveAt(carrierCatalogId, at, tx);
  }

  /**
   * Create a new rate card. Fails with {@link RateCardOverlapError}
   * when the proposed window overlaps an existing active card.
   * Inactive cards are ignored for overlap purposes — operators
   * deactivate a card before replacing it.
   */
  async createCard(
    input: CarrierRateCardUpsertInput,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateCardRow> {
    const active = input.active ?? true;
    if (active) {
      const overlap = await this.cardRepo.findOverlapping(
        input.carrierCatalogId,
        input.validFrom,
        input.validTo ?? null,
        null,
        tx,
      );
      if (overlap.length > 0) {
        throw new RateCardOverlapError(
          `Rate-card validity window overlaps ${overlap.length} active card(s).`,
          {
            carrierCatalogId: input.carrierCatalogId,
            overlapIds: overlap.map((c) => c.id),
          },
        );
      }
    }
    return this.cardRepo.create(input, tx);
  }

  setCardActive(
    id: string,
    active: boolean,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateCardRow> {
    return this.cardRepo.setActive(id, active, tx);
  }

  deleteCard(id: string, tx?: Prisma.TransactionClient): Promise<void> {
    return this.cardRepo.delete(id, tx);
  }

  // ---- Rate-row CRUD ------------------------------------------------------

  listRows(
    rateCardId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly CarrierRateRowEntry[]> {
    return this.rowRepo.listByRateCard(rateCardId, tx);
  }

  createRow(
    input: CarrierRateRowInsertInput,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateRowEntry> {
    return this.rowRepo.create(input, tx);
  }

  createRows(
    inputs: readonly CarrierRateRowInsertInput[],
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    return this.rowRepo.createMany(inputs, tx);
  }

  deleteRowsForCard(
    rateCardId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    return this.rowRepo.deleteByRateCard(rateCardId, tx);
  }

  findMatchingRow(
    filter: RateRowLookupFilter,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateRowEntry | null> {
    return this.rowRepo.findMatching(filter, tx);
  }
}
