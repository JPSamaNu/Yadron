-- Addresses module — per-account address book + MX postal-code cache
-- Task 17.1 / 17.2, Requirements 6.1 / 6.2 / 6.3 / 6.4 / 6.5.

-- CreateTable
CREATE TABLE "address" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "recipient_name" TEXT NOT NULL,
    "company_name" TEXT,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "street" TEXT NOT NULL,
    "num_ext" TEXT NOT NULL,
    "num_int" TEXT,
    "colonia" TEXT NOT NULL,
    "municipality" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "postal_code" TEXT NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "notes" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "address_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "postal_code" (
    "code" TEXT NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "colonia" TEXT NOT NULL,
    "municipality" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "postal_code_pkey" PRIMARY KEY ("code","colonia","country_code")
);

-- CreateIndex
CREATE UNIQUE INDEX "address_account_id_name_key" ON "address"("account_id", "name");

-- CreateIndex
CREATE INDEX "address_account_id_is_default_idx" ON "address"("account_id", "is_default");

-- CreateIndex
CREATE INDEX "address_account_id_idx" ON "address"("account_id");

-- CreateIndex
CREATE INDEX "address_postal_code_idx" ON "address"("postal_code");

-- CreateIndex
CREATE INDEX "postal_code_code_country_code_idx" ON "postal_code"("code", "country_code");

-- AddForeignKey
ALTER TABLE "address" ADD CONSTRAINT "address_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
