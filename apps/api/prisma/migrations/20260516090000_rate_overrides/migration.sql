-- Rates module — margin policies + user / group / account rate overrides.
-- Task 19.1 / 19.5, Requirements 9.* / 15.6 / 15.7.

-- CreateEnum
CREATE TYPE "margin_policy_kind" AS ENUM ('PERCENT', 'FLAT', 'TIERED');

-- CreateTable: margin_policy
CREATE TABLE "margin_policy" (
    "id" UUID NOT NULL,
    "carrier_catalog_id" UUID NOT NULL,
    "kind" "margin_policy_kind" NOT NULL,
    "percent" DECIMAL(9,4),
    "flat_amount" DECIMAL(14,4),
    "flat_currency" CHAR(3),
    "tiers" JSONB,
    "valid_from" TIMESTAMP(3) NOT NULL,
    "valid_to" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "margin_policy_pkey" PRIMARY KEY ("id")
);

-- CreateTable: user_rate_override
CREATE TABLE "user_rate_override" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "carrier_catalog_id" UUID NOT NULL,
    "service_code" TEXT,
    "kind" "margin_policy_kind" NOT NULL,
    "percent" DECIMAL(9,4),
    "flat_amount" DECIMAL(14,4),
    "flat_currency" CHAR(3),
    "tiers" JSONB,
    "valid_from" TIMESTAMP(3) NOT NULL,
    "valid_to" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_rate_override_pkey" PRIMARY KEY ("id")
);

-- CreateTable: group_rate_override
CREATE TABLE "group_rate_override" (
    "id" UUID NOT NULL,
    "user_group_id" UUID NOT NULL,
    "carrier_catalog_id" UUID NOT NULL,
    "service_code" TEXT,
    "kind" "margin_policy_kind" NOT NULL,
    "percent" DECIMAL(9,4),
    "flat_amount" DECIMAL(14,4),
    "flat_currency" CHAR(3),
    "tiers" JSONB,
    "valid_from" TIMESTAMP(3) NOT NULL,
    "valid_to" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_rate_override_pkey" PRIMARY KEY ("id")
);

-- CreateTable: account_rate_override
CREATE TABLE "account_rate_override" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "carrier_catalog_id" UUID NOT NULL,
    "service_code" TEXT,
    "kind" "margin_policy_kind" NOT NULL,
    "percent" DECIMAL(9,4),
    "flat_amount" DECIMAL(14,4),
    "flat_currency" CHAR(3),
    "tiers" JSONB,
    "valid_from" TIMESTAMP(3) NOT NULL,
    "valid_to" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_rate_override_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "margin_policy_carrier_catalog_id_active_idx" ON "margin_policy"("carrier_catalog_id", "active");
CREATE INDEX "margin_policy_valid_from_idx" ON "margin_policy"("valid_from");

CREATE INDEX "user_rate_override_user_id_carrier_catalog_id_active_idx" ON "user_rate_override"("user_id", "carrier_catalog_id", "active");
CREATE INDEX "user_rate_override_carrier_catalog_id_idx" ON "user_rate_override"("carrier_catalog_id");
CREATE INDEX "user_rate_override_valid_from_idx" ON "user_rate_override"("valid_from");

CREATE INDEX "group_rate_override_user_group_id_carrier_catalog_id_acti_idx" ON "group_rate_override"("user_group_id", "carrier_catalog_id", "active");
CREATE INDEX "group_rate_override_carrier_catalog_id_idx" ON "group_rate_override"("carrier_catalog_id");
CREATE INDEX "group_rate_override_valid_from_idx" ON "group_rate_override"("valid_from");

CREATE INDEX "account_rate_override_account_id_carrier_catalog_id_activ_idx" ON "account_rate_override"("account_id", "carrier_catalog_id", "active");
CREATE INDEX "account_rate_override_carrier_catalog_id_idx" ON "account_rate_override"("carrier_catalog_id");
CREATE INDEX "account_rate_override_valid_from_idx" ON "account_rate_override"("valid_from");

-- AddForeignKey
ALTER TABLE "margin_policy" ADD CONSTRAINT "margin_policy_carrier_catalog_id_fkey" FOREIGN KEY ("carrier_catalog_id") REFERENCES "carrier_catalog"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE "user_rate_override" ADD CONSTRAINT "user_rate_override_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "user_rate_override" ADD CONSTRAINT "user_rate_override_carrier_catalog_id_fkey" FOREIGN KEY ("carrier_catalog_id") REFERENCES "carrier_catalog"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE "group_rate_override" ADD CONSTRAINT "group_rate_override_user_group_id_fkey" FOREIGN KEY ("user_group_id") REFERENCES "user_group"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "group_rate_override" ADD CONSTRAINT "group_rate_override_carrier_catalog_id_fkey" FOREIGN KEY ("carrier_catalog_id") REFERENCES "carrier_catalog"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

ALTER TABLE "account_rate_override" ADD CONSTRAINT "account_rate_override_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "account_rate_override" ADD CONSTRAINT "account_rate_override_carrier_catalog_id_fkey" FOREIGN KEY ("carrier_catalog_id") REFERENCES "carrier_catalog"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
