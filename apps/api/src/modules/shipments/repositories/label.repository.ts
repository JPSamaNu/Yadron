/**
 * `LabelRepository` — thin Prisma wrapper over the `label` table
 * (task 21.2).
 *
 * Design refs:
 *   - §2.1 — a Label is one-to-one with a Shipment (DB enforces
 *     via `UNIQUE(shipment_id)`).
 *   - §3.3 — the outbox handler creates the label row once the
 *     carrier adapter returns a `CarrierLabel`.
 *
 * Requirement refs:
 *   - 10.4 — label data flows through object storage; the row
 *     persists only the `storage_key` reference.
 *   - 14.6 — blobs never land in the DB.
 */

import { Injectable } from '@nestjs/common';
import {
  LabelFormat as PrismaLabelFormat,
  Prisma,
  type Label as PrismaLabel,
} from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type { Label, LabelInsertInput } from '../domain/shipment-types';

type TxClient = Pick<Prisma.TransactionClient, 'label'>;

const LABEL_SELECT = {
  id: true,
  shipmentId: true,
  format: true,
  storageKey: true,
  trackingNumber: true,
  carrierReference: true,
  createdAt: true,
} as const satisfies Prisma.LabelSelect;

function toLabel(row: Pick<PrismaLabel, keyof typeof LABEL_SELECT>): Label {
  return {
    id: row.id,
    shipmentId: row.shipmentId,
    format: row.format,
    storageKey: row.storageKey,
    trackingNumber: row.trackingNumber,
    carrierReference: row.carrierReference,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class LabelRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByShipmentId(
    shipmentId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<Label | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.label.findUnique({
      where: { shipmentId },
      select: LABEL_SELECT,
    });
    return row === null ? null : toLabel(row);
  }

  async insert(
    input: LabelInsertInput,
    tx?: Prisma.TransactionClient,
  ): Promise<Label> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.label.create({
      data: {
        id: input.id,
        shipment: { connect: { id: input.shipmentId } },
        format: input.format as PrismaLabelFormat,
        storageKey: input.storageKey,
        trackingNumber: input.trackingNumber,
        carrierReference: input.carrierReference,
      },
      select: LABEL_SELECT,
    });
    return toLabel(row);
  }
}
