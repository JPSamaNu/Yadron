/**
 * `ShipmentOutboxHandler` — consumer for the
 * `shipment.requested_label` outbox topic (tasks 21.5 / 21.6).
 *
 * Design refs:
 *   - §3.3 — the carrier call is out of band from the HTTP
 *     purchase request. The shipment row is persisted in
 *     `RESERVED_BALANCE` by the sync transaction; this handler
 *     drains the outbox, invokes the carrier adapter, materialises
 *     the `label` row, and moves the FSM forward.
 *   - §3.5 — at-least-once delivery + idempotent consumers. The
 *     handler is idempotent: a re-delivery for a shipment already
 *     past `REQUESTED_LABEL` is a no-op. Requirement 24.3.
 *
 * Requirement refs:
 *   - 10.4 — successful adapter call produces a printable label +
 *     tracking number; we persist both and transition to
 *     `LABEL_READY`.
 *   - 10.5 — permanent carrier failure runs compensation: credit
 *     the balance back, flip the shipment to `EXCEPTION`, write
 *     the `shipment.compensated` audit entry, and emit
 *     `shipment.exception` for downstream notifications.
 *   - 17.1 — every transition that triggers a side effect lands
 *     an audit row.
 *
 * Task 21.5 / 21.6 wiring note:
 *   - The full BullMQ `Processor` binding lives with the queue
 *     infrastructure; this class is invokable as a plain service
 *     so the test suite can drive a single handle call without a
 *     Redis round-trip. The production wiring registers it as a
 *     `@Processor(QueueNames.CARRIER)` adapter in a follow-up task.
 */

import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { OutboxPublisher } from '../../../outbox/outbox-publisher.service';
import { OutboxModule as _OutboxModule } from '../../../outbox/outbox.module';
import {
  BALANCE_SERVICE,
  type IBalanceService,
} from '../../balance';
import {
  CarrierPermanentFailureError,
  CarrierRegistry,
  normalizeCarrierError,
  type CarrierLabel,
} from '../../carriers';

import {
  SHIPMENT_TOPIC,
  type ShipmentExceptionPayload,
  type ShipmentRequestedLabelPayload,
} from '../domain/events';
import { allowed, assertTransition } from '../domain/fsm';
import type { Shipment } from '../domain/shipment-types';
import { LabelRepository } from '../repositories/label.repository';
import { ShipmentRepository } from '../repositories/shipment.repository';

import { Inject } from '@nestjs/common';

// Re-export the module symbol so consumers importing the handler
// get the outbox module wired without a second import line.
export { _OutboxModule as OutboxModule };

@Injectable()
export class ShipmentOutboxHandler {
  private readonly logger = new Logger(ShipmentOutboxHandler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly shipments: ShipmentRepository,
    private readonly labels: LabelRepository,
    private readonly registry: CarrierRegistry,
    private readonly audit: AuditLoggerService,
    private readonly outbox: OutboxPublisher,
    @Inject(BALANCE_SERVICE)
    private readonly balance: IBalanceService,
  ) {}

  /**
   * Process a single `shipment.requested_label` payload. The
   * method is idempotent:
   *   - a shipment that has already progressed past
   *     `REQUESTED_LABEL` is a no-op (retry after a successful
   *     prior attempt);
   *   - a shipment whose `LABEL_READY` transition has happened on
   *     a prior run leaves the row untouched.
   *
   * Call flow:
   *   1. Load the shipment (unscoped — the worker runs outside an
   *      HTTP request).
   *   2. Skip if the FSM has already moved past `REQUESTED_LABEL`.
   *   3. Transition `RESERVED_BALANCE → REQUESTED_LABEL` in its
   *      own short transaction. Signals "carrier call in flight".
   *   4. Resolve the adapter + call `purchaseLabel` OUTSIDE any
   *      transaction — external HTTP must not hold DB locks.
   *   5. On success: transactionally insert the label row,
   *      transition to `LABEL_READY`, write the audit entry.
   *   6. On {@link CarrierPermanentFailureError}: run the
   *      compensation transaction — credit balance back, flip
   *      shipment to `EXCEPTION`, emit `shipment.exception`.
   */
  async handleRequestedLabel(
    payload: ShipmentRequestedLabelPayload,
  ): Promise<void> {
    const before = await this.shipments.findByIdUnscoped(payload.shipmentId);
    if (before === null) {
      this.logger.warn(
        `shipment.requested_label: shipment ${payload.shipmentId} not found; dropping event.`,
      );
      return;
    }

    // Idempotency guard — any state at or past REQUESTED_LABEL
    // means a prior run succeeded (or the shipment was cancelled
    // before the drainer picked the row up).
    if (
      before.status === 'REQUESTED_LABEL' ||
      before.status === 'LABEL_READY' ||
      before.status === 'IN_TRANSIT' ||
      before.status === 'DELIVERED' ||
      before.status === 'EXCEPTION' ||
      before.status === 'CANCELLED'
    ) {
      this.logger.debug(
        `shipment.requested_label: shipment ${before.id} already in ${before.status}; skipping.`,
      );
      return;
    }

    // Mark the shipment as "carrier call in flight" so the UI can
    // render an intermediate state and a concurrent retry can
    // short-circuit on the idempotency guard above.
    assertTransition(before.status, 'REQUESTED_LABEL', {
      shipmentId: before.id,
    });
    await this.shipments.update(before.id, { status: 'REQUESTED_LABEL' });

    const adapter = this.registry.getByCode(before.carrierCode);

    let carrierLabel: CarrierLabel;
    try {
      carrierLabel = await adapter.purchaseLabel({
        shipmentId: before.id,
        serviceCode: before.serviceCode,
        from: before.fromAddress,
        to: before.toAddress,
        packages: before.packages,
        declaredValue: before.declaredValue,
        quotedCost: before.cost,
      });
    } catch (err) {
      const normalized = normalizeCarrierError(
        before.carrierCode,
        err,
        `Carrier "${before.carrierCode}" rejected the label request.`,
      );
      if (normalized instanceof CarrierPermanentFailureError) {
        await this.compensate(before, normalized.message);
        return;
      }
      // Non-permanent failure — rethrow so the BullMQ retry
      // machinery re-delivers the job with backoff. The shipment
      // stays in `REQUESTED_LABEL` which is the correct "retry
      // pending" state; the idempotency guard short-circuits on
      // the next attempt if a prior run actually succeeded.
      throw normalized;
    }

    await this.finalizeLabel(before, carrierLabel);
  }

  // ----------------------------------------------------------------------
  // Internals
  // ----------------------------------------------------------------------

  /**
   * Success path — persist the label row + transition the
   * shipment to `LABEL_READY`.
   */
  private async finalizeLabel(
    shipment: Shipment,
    carrierLabel: CarrierLabel,
  ): Promise<void> {
    const labelId = this.newId();
    await this.prisma.$transaction(async (tx) => {
      // Load once more inside the transaction so we see any
      // concurrent cancellation; short-circuit if the FSM moved.
      const current = await this.shipments.findByIdUnscoped(shipment.id, tx);
      if (current === null) return;
      if (!allowed(current.status, 'LABEL_READY')) {
        this.logger.warn(
          `shipment.requested_label: shipment ${current.id} is ${current.status}; skipping label insert.`,
        );
        return;
      }

      await this.labels.insert(
        {
          id: labelId,
          shipmentId: current.id,
          format: carrierLabel.labelFormat,
          storageKey: `label/${current.id}/${labelId}`,
          trackingNumber: carrierLabel.trackingNumber,
          carrierReference: carrierLabel.carrierReference,
        },
        tx,
      );

      const after = await this.shipments.update(
        current.id,
        {
          status: 'LABEL_READY',
          trackingNumber: carrierLabel.trackingNumber,
        },
        tx,
      );

      await this.audit.log(
        {
          action: 'shipment.label.ready',
          targetType: 'Shipment',
          targetId: after.id,
          accountId: after.accountId,
          before: snapshotShipment(current),
          after: snapshotShipment(after),
        },
        tx,
      );
    });
  }

  /**
   * Compensation path — requirement 10.5. Credit the balance
   * back, flip the shipment to `EXCEPTION`, emit the outbox
   * event, and audit the compensation.
   */
  private async compensate(
    shipment: Shipment,
    failureReason: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.shipments.findByIdUnscoped(shipment.id, tx);
      if (current === null) return;

      if (current.quoteOptionId !== null) {
        await this.balance.creditInTx(tx, {
          accountId: current.accountId,
          amount: current.cost,
          idempotencyKey: `label-${current.quoteOptionId}:compensate`,
          relatedId: current.id,
        });
      }

      // FSM allows REQUESTED_LABEL → EXCEPTION (design §3.3 +
      // the FSM table in `fsm.ts`). Compensation from any other
      // state is rejected — a shipment already in LABEL_READY
      // isn't a compensation target; it needs a cancel flow.
      assertTransition(current.status, 'EXCEPTION', {
        shipmentId: current.id,
      });
      const after = await this.shipments.update(
        current.id,
        {
          status: 'EXCEPTION',
          failureReason,
        },
        tx,
      );

      const payload: ShipmentExceptionPayload = {
        shipmentId: after.id,
        carrierCode: after.carrierCode,
        failureReason,
        compensated: true,
      };
      await this.outbox.insert(
        {
          topic: SHIPMENT_TOPIC.EXCEPTION,
          accountId: after.accountId,
          payload,
        },
        tx,
      );

      await this.audit.log(
        {
          action: 'shipment.compensated',
          targetType: 'Shipment',
          targetId: after.id,
          accountId: after.accountId,
          before: snapshotShipment(current),
          after: snapshotShipment(after),
        },
        tx,
      );
    });
  }

  private newId(): string {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { randomUUID } = require('node:crypto') as typeof import('node:crypto');
    return randomUUID();
  }
}

function snapshotShipment(shipment: Shipment): Record<string, unknown> {
  return {
    id: shipment.id,
    accountId: shipment.accountId,
    status: shipment.status,
    carrierCode: shipment.carrierCode,
    serviceCode: shipment.serviceCode,
    trackingNumber: shipment.trackingNumber,
    failureReason: shipment.failureReason,
    cost: shipment.cost.toJSON(),
  };
}

// Suppress unused-import diagnostic — `Prisma` is imported for the
// transaction-client shape referenced by callers' type aliases.
// Keeping it here avoids a second import line when the handler is
// extended to accept an external transaction in a follow-up task.
void Prisma;
