-- Carriers module — catalog + rate cards + rate rows
-- Tasks 18.6 / 18.7, Requirements 7.* / 8.1 / 15.1 / 15.2 / 15.3.

-- CreateTable: carrier_catalog
CREATE TABLE "carrier_catalog" (
    "id" UUID NOT NULL,
    "carrier_code" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "country_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "capabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "carrier_catalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable: carrier_rate_card
CREATE TABLE "carrier_rate_card" (
    "id" UUID NOT NULL,
    "carrier_catalog_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'MXN',
    "valid_from" TIMESTAMP(3) NOT NULL,
    "valid_to" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carrier_rate_card_pkey" PRIMARY KEY ("id")
);

-- CreateTable: carrier_rate_row
CREATE TABLE "carrier_rate_row" (
    "id" UUID NOT NULL,
    "rate_card_id" UUID NOT NULL,
    "from_country" CHAR(2) NOT NULL,
    "from_zone" TEXT NOT NULL,
    "to_country" CHAR(2) NOT NULL,
    "to_zone" TEXT NOT NULL,
    "weight_min" DECIMAL(10,3) NOT NULL,
    "weight_max" DECIMAL(10,3) NOT NULL,
    "price" DECIMAL(14,4) NOT NULL,
    "min_charge" DECIMAL(14,4),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carrier_rate_row_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "carrier_catalog_carrier_code_key" ON "carrier_catalog"("carrier_code");

-- CreateIndex
CREATE INDEX "carrier_catalog_active_idx" ON "carrier_catalog"("active");

-- CreateIndex
CREATE INDEX "carrier_rate_card_carrier_catalog_id_active_idx" ON "carrier_rate_card"("carrier_catalog_id", "active");

-- CreateIndex
CREATE INDEX "carrier_rate_card_valid_from_idx" ON "carrier_rate_card"("valid_from");

-- CreateIndex
CREATE INDEX "carrier_rate_card_valid_to_idx" ON "carrier_rate_card"("valid_to");

-- CreateIndex
CREATE INDEX "carrier_rate_row_rate_card_id_from_country_from_zone_to_cou_idx" ON "carrier_rate_row"("rate_card_id", "from_country", "from_zone", "to_country", "to_zone", "weight_min");

-- CreateIndex
CREATE INDEX "carrier_rate_row_rate_card_id_idx" ON "carrier_rate_row"("rate_card_id");

-- AddForeignKey
ALTER TABLE "carrier_rate_card" ADD CONSTRAINT "carrier_rate_card_carrier_catalog_id_fkey" FOREIGN KEY ("carrier_catalog_id") REFERENCES "carrier_catalog"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "carrier_rate_row" ADD CONSTRAINT "carrier_rate_row_rate_card_id_fkey" FOREIGN KEY ("rate_card_id") REFERENCES "carrier_rate_card"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
