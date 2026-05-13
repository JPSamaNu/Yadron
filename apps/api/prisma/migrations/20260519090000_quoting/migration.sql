-- Quoting module — Quote + QuoteOption tables (P1.6 / task 20.4).
-- Design refs: §2.1, §3.3.
-- Requirements: 8.1, 8.5, 8.6, 8.7, 10.2.

-- CreateEnum: quote_status
CREATE TYPE "quote_status" AS ENUM (
    'PENDING',
    'READY',
    'EXPIRED'
);

-- CreateTable: quote
CREATE TABLE "quote" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    -- Snapshots stored inline so historical quotes survive edits
    -- to address book rows (design §3.3 / requirement 8.1).
    "from_address" JSONB NOT NULL,
    "to_address" JSONB NOT NULL,
    "packages" JSONB NOT NULL,
    "declared_value_amount" DECIMAL(14,4) NOT NULL,
    "declared_value_currency" CHAR(3) NOT NULL,
    "status" "quote_status" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable: quote_option
CREATE TABLE "quote_option" (
    "id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "carrier_code" TEXT NOT NULL,
    "service_code" TEXT NOT NULL,
    "service_name" TEXT NOT NULL,
    "base_rate_amount" DECIMAL(14,4) NOT NULL,
    "base_rate_currency" CHAR(3) NOT NULL,
    "margin_amount" DECIMAL(14,4) NOT NULL,
    "final_price_amount" DECIMAL(14,4) NOT NULL,
    "final_price_currency" CHAR(3) NOT NULL,
    "effective_rate_basis" TEXT NOT NULL,
    "estimated_transit_days_min" INTEGER NOT NULL,
    "estimated_transit_days_max" INTEGER NOT NULL,
    "meta" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_option_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: quote
CREATE INDEX "quote_account_id_idx" ON "quote"("account_id");
CREATE INDEX "quote_user_id_idx" ON "quote"("user_id");
CREATE INDEX "quote_expires_at_idx" ON "quote"("expires_at");
CREATE INDEX "quote_status_idx" ON "quote"("status");

-- CreateIndex: quote_option
CREATE UNIQUE INDEX "quote_option_quote_id_carrier_code_service_code_key"
    ON "quote_option"("quote_id", "carrier_code", "service_code");
CREATE INDEX "quote_option_quote_id_idx" ON "quote_option"("quote_id");

-- AddForeignKey: quote
ALTER TABLE "quote" ADD CONSTRAINT "quote_account_id_fkey"
    FOREIGN KEY ("account_id") REFERENCES "account"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "quote" ADD CONSTRAINT "quote_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "user"("id")
    ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey: quote_option
ALTER TABLE "quote_option" ADD CONSTRAINT "quote_option_quote_id_fkey"
    FOREIGN KEY ("quote_id") REFERENCES "quote"("id")
    ON DELETE CASCADE ON UPDATE RESTRICT;
