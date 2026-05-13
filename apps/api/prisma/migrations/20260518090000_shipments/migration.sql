-- Shipments module — Shipment + Label tables (P1.7 / tasks 21.1 / 21.2).
-- Design refs: §2.1, §3.3, §3.5.
-- Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 14.6 (baseline).

-- CreateEnum: shipment_status
CREATE TYPE "shipment_status" AS ENUM (
    'DRAFT',
    'RESERVED_BALANCE',
    'REQUESTED_LABEL',
    'LABEL_READY',
    'IN_TRANSIT',
    'DELIVERED',
    'EXCEPTION',
    'CANCELLED'
);

-- CreateEnum: label_format
CREATE TYPE "label_format" AS ENUM ('PDF', 'ZPL', 'PNG');

-- CreateTable: shipment
CREATE TABLE "shipment" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "shipment_status" NOT NULL DEFAULT 'DRAFT',
    -- `quote_option_id` is @unique so the same QuoteOption can only
    -- materialise into at most one Shipment (PBT: Property 13). The
    -- FK itself lands when the QuoteOption table arrives with the
    -- quoting module (task 20.4) — kept as a plain UUID column for now.
    "quote_option_id" UUID,
    "carrier_code" TEXT NOT NULL,
    "carrier_catalog_id" UUID NOT NULL,
    "service_code" TEXT NOT NULL,
    -- Address + package snapshots live on the row so historical
    -- shipments survive edits / deletions of the source address book
    -- rows (requirement 6.4 / §3.3).
    "from_address" JSONB NOT NULL,
    "to_address" JSONB NOT NULL,
    "packages" JSONB NOT NULL,
    "declared_value_amount" DECIMAL(14,4) NOT NULL,
    "declared_value_currency" CHAR(3) NOT NULL,
    "cost_amount" DECIMAL(14,4) NOT NULL,
    "cost_currency" CHAR(3) NOT NULL,
    "tracking_number" TEXT,
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable: label
CREATE TABLE "label" (
    "id" UUID NOT NULL,
    "shipment_id" UUID NOT NULL,
    "format" "label_format" NOT NULL,
    "storage_key" TEXT NOT NULL,
    "tracking_number" TEXT NOT NULL,
    "carrier_reference" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "label_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: shipment
CREATE UNIQUE INDEX "shipment_quote_option_id_key" ON "shipment"("quote_option_id");
CREATE INDEX "shipment_account_id_idx" ON "shipment"("account_id");
CREATE INDEX "shipment_user_id_idx" ON "shipment"("user_id");
CREATE INDEX "shipment_status_idx" ON "shipment"("status");
CREATE INDEX "shipment_tracking_number_idx" ON "shipment"("tracking_number");
CREATE INDEX "shipment_carrier_catalog_id_idx" ON "shipment"("carrier_catalog_id");

-- CreateIndex: label
CREATE UNIQUE INDEX "label_shipment_id_key" ON "label"("shipment_id");
CREATE INDEX "label_tracking_number_idx" ON "label"("tracking_number");

-- AddForeignKey: shipment
ALTER TABLE "shipment" ADD CONSTRAINT "shipment_account_id_fkey"
    FOREIGN KEY ("account_id") REFERENCES "account"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "shipment" ADD CONSTRAINT "shipment_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "user"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "shipment" ADD CONSTRAINT "shipment_carrier_catalog_id_fkey"
    FOREIGN KEY ("carrier_catalog_id") REFERENCES "carrier_catalog"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey: label
ALTER TABLE "label" ADD CONSTRAINT "label_shipment_id_fkey"
    FOREIGN KEY ("shipment_id") REFERENCES "shipment"("id")
    ON DELETE CASCADE ON UPDATE RESTRICT;
