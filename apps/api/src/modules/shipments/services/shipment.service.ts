/**
 * `ShipmentService` — application orchestrator for the shipments
 * module (tasks 21.3 / 21.7 / 21.8).
 *
 * Design refs:
 *   - §3.3 — purchase + cancel + compensation flows all live here.
 *     Transactional consistency guarantees (domain write + outbox
 *     insert + audit entry in a single `$transaction`) come from
 *     design §3.5.
 *   - §1.9 — the resolver-gated controller is the authoritative
 *     entry point; this service runs *after* the guard allows the
 *     call. Defensive `permissionResolver.assert(...)` calls stay
 *     in the outbox handler / worker path where the HTTP guard
 *     isn't in play.
 *
 * Requirement refs:
 *   - 10.1 — FSM enforcement is the service's job; repositories
 *     do not validate transitions. Every status change runs
 *     through {@link assertTransition} in `domain/fsm.ts`.
 *   - 10.2 — the label-purchase transaction:
 *       (a) load the QuoteOption, assert freshness, reject already-
 *           materialised options with {@link QuoteExpiredError};
 *       (b) resolve the carrier catalog row (the port returns only
 *           the code; we enrich here so the shipment stores the
 *           stable FK);
 *       (c) debit balance through the stub {@link IBalanceService};
 *       (d) insert the shipment in `RESERVED_BALANCE`;
 *       (e) publish `shipment.requested_label` onto the outbox;
 *       (f) write a `shipment.created` audit entry.
 *     Every step happens inside the same `prisma.$transaction`,
 *     so a failure anywhere rolls the whole thing back
 *     (requirement 10.3).
 *   - 10.6 — cancellation is gated on the FSM; `IN_TRANSIT` and
 *     everything after rejects with `SHIPMENT_CANCEL_FORBIDDEN`.
 *   - 17.1 — every mutating path writes a `shipment.*` audit entry.
 *
 * The service does NOT invoke the carrier adapter directly at
 * purchase time. The outbox drainer picks up the
 * `shipment.requested_label` event and dispatches it to the
 * {@link ShipmentOutboxHandler}, which calls
 * `CarrierRegistry.getByCode(...).purchaseLabel(...)` out of band.
 * This keeps the HTTP purchase call synchronous + idempotent: no
 * external HTTP I/O runs inside the DB transaction.
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { OutboxPublisher } from '../../../outbox/outbox-publisher.service';
import {
  BALANCE_SERVICE,
  type IBalanceService,
} from '../../balance';
import { CarrierCatalogService } from '../../carriers';
import type { DataScopedPrincipal } from '../../permissions';
import { assertNotExpired } from '../../quoting';

import {
  QuoteExpiredError,
  ShipmentCancelForbiddenError,
  ShipmentNotFoundError,
} from '../domain/errors';
import {
  SHIPMENT_TOPIC,
  type ShipmentCancelledPayload,
  type ShipmentRequestedLabelPayload,
} from '../domain/events';
import { assertTransition } from '../domain/fsm';
import {
  QUOTE_OPTION_LOOKUP,
  type IQuoteOptionLookup,
} from '../domain/quote-lookup.port';
import type {
  PurchaseLabelServiceInput,
  Shipment,
} from '../domain/shipment-types';
import { ShipmentRepository } from '../repositories/shipment.repository';

/**
 * Optional inputs for `cancel` — callers supply a free-form reason
 * that lands on the audit entry + the outbox payload. The shipment
 * id comes from the controller's URL binding.
 */
export interface CancelShipmentInput {
  readonly reason?: string | undefined;
}

@Injectable()
export class ShipmentService {
  private readonly logger = new Logger(ShipmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: ShipmentRepository,
    private readonly audit: AuditLoggerService,
    private readonly outbox: OutboxPublisher,
    private readonly carrierCatalog: CarrierCatalogService,
    @Inject(QUOTE_OPTION_LOOKUP)
    private readonly quoteOptions: IQuoteOptionLookup,
    @Inject(BALANCE_SERVICE)
    private readonly balance: IBalanceService,
  ) {}

  /**
   * Purchase a label from a `QuoteOption`.
   *
   * Pre-conditions (validated before the transaction opens):
   *   - the option exists and belongs to the caller's account;
   *   - the option has not yet materialised into a shipment
   *     (the DB unique constraint is the final backstop);
   *   - the option is still fresh (`expiresAt > now`, enforced
   *     via {@link assertNotExpired} from the quoting module).
   */
  async purchaseLabel(input: PurchaseLabelServiceInput): Promise<Shipment> {
    const option = await this.quoteOptions.findById(input.quoteOptionId);
    if (option === null) {
      throw new QuoteExpiredError(
        `Quote option ${input.quoteOptionId} not found.`,
        { quoteOptionId: input.quoteOptionId },
      );
    }
    if (option.accountId !== input.accountId) {
      // Same 410 envelope so cross-tenant existence never leaks —
      // the quoting repository enforces tenant scope, this is a
      // belt-and-suspenders check in case a caller bypasses the
      // controller's principal check.
      throw new QuoteExpiredError(
        `Quote option ${input.quoteOptionId} is not available.`,
        { quoteOptionId: input.quoteOptionId },
      );
    }
    if (option.materializedShipmentId !== null) {
      throw new QuoteExpiredError(
        `Quote option ${input.quoteOptionId} has already been purchased.`,
        {
          quoteOptionId: input.quoteOptionId,
          shipmentId: option.materializedShipmentId,
        },
      );
    }
    assertNotExpired(option);

    // Resolve catalog id from the carrier code. Looked up outside
    // the transaction — the catalog is effectively static over the
    // purchase window and keeping the transaction short matters
    // more than the negligible consistency concern.
    const catalog = await this.carrierCatalog.findByCode(option.carrierCode);
    if (catalog === null) {
      throw new QuoteExpiredError(
        `Carrier "${option.carrierCode}" is not registered.`,
        { quoteOptionId: input.quoteOptionId, carrierCode: option.carrierCode },
      );
    }

    const shipmentId = this.newId();

    return this.prisma.$transaction(async (tx) => {
      // 1. Debit balance through the Phase-1 stub. The shipment
      //    id doubles as the `relatedId` so a future reconciliation
      //    query can correlate movements without a second column.
      await this.balance.debitInTx(tx, {
        accountId: option.accountId,
        amount: option.cost,
        idempotencyKey: `label-${option.id}`,
        relatedId: shipmentId,
      });

      // 2. Insert the shipment in its initial state. The FSM
      //    validates the transition from a synthetic `DRAFT`
      //    pivot — we never persist DRAFT; it is the implicit
      //    starting state the FSM table lists `RESERVED_BALANCE`
      //    as reachable from.
      assertTransition('DRAFT', 'RESERVED_BALANCE', {
        shipmentId,
        reason: 'initial-state',
      });

      const shipment = await this.repo.insert(
        {
          id: shipmentId,
          accountId: option.accountId,
          userId: input.actorUserId,
          status: 'RESERVED_BALANCE',
          quoteOptionId: option.id,
          carrierCode: option.carrierCode,
          carrierCatalogId: catalog.id,
          serviceCode: option.serviceCode,
          fromAddress: option.from,
          toAddress: option.to,
          packages: option.packages,
          declaredValue: option.declaredValue,
          cost: option.cost,
        },
        tx,
      );

      // 3. Hand off carrier purchase to the outbox. The drainer
      //    dispatches `shipment.requested_label` to the
      //    `ShipmentOutboxHandler`, which calls the registered
      //    adapter's `purchaseLabel` method outside the transaction.
      const payload: ShipmentRequestedLabelPayload = {
        shipmentId: shipment.id,
        carrierCode: shipment.carrierCode,
      };
      await this.outbox.insert(
        {
          topic: SHIPMENT_TOPIC.REQUESTED_LABEL,
          accountId: shipment.accountId,
          payload,
        },
        tx,
      );

      // 4. Best-effort "mark as materialised" — no-op against the
      //    current schema (the DB unique index is the backstop).
      await this.quoteOptions.markMaterialized(option.id, shipment.id, tx);

      // 5. Audit the creation. The `before` snapshot is absent
      //    (the row did not exist); `after` carries the minimal
      //    shape operators care about.
      await this.audit.log(
        {
          action: 'shipment.created',
          targetType: 'Shipment',
          targetId: shipment.id,
          accountId: shipment.accountId,
          actorUserId: input.actorUserId,
          after: this.snapshot(shipment),
        },
        tx,
      );

      return shipment;
    });
  }

  /**
   * Cancel an open shipment. The FSM decides whether the
   * transition is legal; the only states that accept a
   * user-initiated cancel are `DRAFT`, `RESERVED_BALANCE`, and
   * `LABEL_READY`. Every other state surfaces
   * {@link ShipmentCancelForbiddenError} (409).
   */
  async cancel(
    shipmentId: string,
    principal: DataScopedPrincipal,
    input: CancelShipmentInput = {},
  ): Promise<Shipment> {
    const before = await this.findByIdOrThrow(shipmentId, principal);

    // FSM guard up front so the refusal is deterministic and the
    // user sees `SHIPMENT_CANCEL_FORBIDDEN` without a transaction
    // rollback muddying the response.
    if (!this.canCancelFromStatus(before.status)) {
      throw new ShipmentCancelForbiddenError(
        `Shipment in status ${before.status} cannot be cancelled.`,
        {
          shipmentId,
          status: before.status,
        },
      );
    }

    return this.prisma.$transaction(async (tx) => {
      assertTransition(before.status, 'CANCELLED', { shipmentId });

      const after = await this.repo.update(
        shipmentId,
        {
          status: 'CANCELLED',
          failureReason: input.reason ?? null,
        },
        tx,
      );

      const payload: ShipmentCancelledPayload = {
        shipmentId: after.id,
        carrierCode: after.carrierCode,
        reason: input.reason ?? null,
      };
      await this.outbox.insert(
        {
          topic: SHIPMENT_TOPIC.CANCELLED,
          accountId: after.accountId,
          payload,
        },
        tx,
      );

      await this.audit.log(
        {
          action: 'shipment.cancelled',
          targetType: 'Shipment',
          targetId: after.id,
          accountId: after.accountId,
          actorUserId: principal.userId,
          before: this.snapshot(before),
          after: this.snapshot(after),
        },
        tx,
      );

      return after;
    });
  }

  /**
   * Fetch a single shipment, scoped to the caller. Returns `null`
   * when the row does not exist or lives outside the caller's
   * tenant scope — the throwing variant lands just below.
   */
  async findById(
    id: string,
    principal: DataScopedPrincipal,
  ): Promise<Shipment | null> {
    return this.repo.findById(id, principal);
  }

  /**
   * Throwing variant of {@link findById}. Controllers use this so
   * the standard `ApiError` envelope lands with the right code +
   * 404 status.
   */
  async findByIdOrThrow(
    id: string,
    principal: DataScopedPrincipal,
  ): Promise<Shipment> {
    const row = await this.repo.findById(id, principal);
    if (row === null) {
      throw new ShipmentNotFoundError(`Shipment ${id} not found.`, {
        shipmentId: id,
      });
    }
    return row;
  }

  /** List shipments visible to the caller under their resolved scope. */
  async list(principal: DataScopedPrincipal): Promise<readonly Shipment[]> {
    return this.repo.list(principal);
  }

  // ---- internals --------------------------------------------------------

  /**
   * Pure predicate describing which statuses a user can cancel
   * from. Duplicated here (rather than walking the FSM table)
   * because the FSM's `RESERVED_BALANCE → CANCELLED` edge is
   * legal but user-cancelling an `IN_TRANSIT` shipment is not —
   * the FSM's `IN_TRANSIT → EXCEPTION` edge is reserved for
   * background compensation, not a UI button.
   */
  private canCancelFromStatus(status: Shipment['status']): boolean {
    return (
      status === 'DRAFT' ||
      status === 'RESERVED_BALANCE' ||
      status === 'LABEL_READY'
    );
  }

  /**
   * Minimal JSON shape for audit `before` / `after` snapshots.
   * Keeps the log row compact while preserving the fields an
   * operator needs when reviewing an incident.
   */
  private snapshot(shipment: Shipment): Record<string, unknown> {
    return {
      id: shipment.id,
      accountId: shipment.accountId,
      userId: shipment.userId,
      status: shipment.status,
      quoteOptionId: shipment.quoteOptionId,
      carrierCode: shipment.carrierCode,
      serviceCode: shipment.serviceCode,
      cost: shipment.cost.toJSON(),
      trackingNumber: shipment.trackingNumber,
      failureReason: shipment.failureReason,
    };
  }

  /**
   * Generate a UUID for a new shipment. Delegates to `crypto.randomUUID`
   * so the service has no dependency on the broader `core/uuid` helper
   * surface — a deliberate choice given this service is at the bottom
   * of the DI graph and should boot without any heavyweight helpers.
   */
  private newId(): string {
    // Node 18+ exposes `crypto.randomUUID` at the globalThis level; we
    // use it through the `crypto` module to keep the tooling happy
    // under `verbatimModuleSyntax`.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { randomUUID } = require('node:crypto') as typeof import('node:crypto');
    return randomUUID();
  }
}

// Re-export the transaction client type so the shipment module's
// outbox handler can share the narrow view without importing the
// full Prisma namespace at its call sites.
export type ShipmentTxClient = Prisma.TransactionClient;
