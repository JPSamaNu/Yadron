-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "citext";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "ltree";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateTable
CREATE TABLE "readiness_marker" (
    "id" SERIAL NOT NULL,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "readiness_marker_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "country" (
    "code" CHAR(2) NOT NULL,
    "name" TEXT NOT NULL,
    "default_currency_code" CHAR(3) NOT NULL,
    "default_locale" TEXT NOT NULL,
    "tax_profile_schema" JSONB NOT NULL,
    "phone_prefix" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "country_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "currency" (
    "code" CHAR(3) NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "minor_units_scale" INTEGER NOT NULL DEFAULT 2,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "currency_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "locale" (
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "fallback" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "locale_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "country_is_active_idx" ON "country"("is_active");

-- CreateIndex
CREATE INDEX "currency_is_active_idx" ON "currency"("is_active");

-- CreateIndex
CREATE INDEX "locale_is_active_idx" ON "locale"("is_active");

-- AddForeignKey
ALTER TABLE "country" ADD CONSTRAINT "country_default_currency_code_fkey" FOREIGN KEY ("default_currency_code") REFERENCES "currency"("code") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "country" ADD CONSTRAINT "country_default_locale_fkey" FOREIGN KEY ("default_locale") REFERENCES "locale"("code") ON DELETE RESTRICT ON UPDATE RESTRICT;

