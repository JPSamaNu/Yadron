-- CreateEnum
CREATE TYPE "tax_data_sharing_policy" AS ENUM ('SHARE_DOWN', 'ISOLATE');

-- CreateEnum
CREATE TYPE "billing_modality" AS ENUM ('PREPAID', 'CREDIT');

-- CreateEnum
CREATE TYPE "invoice_frequency" AS ENUM ('PER_SHIPMENT', 'DAILY', 'WEEKLY', 'MONTHLY', 'OFF');

-- CreateTable
CREATE TABLE "account" (
    "id" UUID NOT NULL,
    "path" ltree NOT NULL,
    "depth" INTEGER NOT NULL,
    "parent_account_id" UUID,
    "tenant_root_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "tax_data_sharing_policy" "tax_data_sharing_policy" NOT NULL DEFAULT 'ISOLATE',
    "billing_modality" "billing_modality" NOT NULL DEFAULT 'PREPAID',
    "credit_limit" DECIMAL(14,4),
    "default_currency_code" CHAR(3) NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "invoice_frequency" "invoice_frequency" NOT NULL DEFAULT 'OFF',
    "disabled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "account_parent_account_id_idx" ON "account"("parent_account_id");

-- CreateIndex
CREATE INDEX "account_tenant_root_id_idx" ON "account"("tenant_root_id");

-- CreateIndex
CREATE INDEX "account_country_code_idx" ON "account"("country_code");

-- CreateIndex
CREATE INDEX "account_default_currency_code_idx" ON "account"("default_currency_code");

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_parent_account_id_fkey" FOREIGN KEY ("parent_account_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_default_currency_code_fkey" FOREIGN KEY ("default_currency_code") REFERENCES "currency"("code") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_country_code_fkey" FOREIGN KEY ("country_code") REFERENCES "country"("code") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ---------------------------------------------------------------------------
-- ltree-specific reinforcements that Prisma's schema DSL cannot express.
-- Design §2.1, §2.3 — requirement 2.11 + requirement 2.2 + requirement 2.6.
-- ---------------------------------------------------------------------------

-- GiST index over `path` so ancestor / subtree queries (`@>`, `<@`) hit an
-- index. Without this every hierarchy walk would sequentially scan `account`.
CREATE INDEX "account_path_gist_idx" ON "account" USING GIST ("path");

-- Requirement 2.11 — the first label of `path` is always the tenant root's id.
-- `ltree`'s `subpath(path, 0, 1)` extracts the first label; we compare it to
-- `tenant_root_id` stringified. The exact formulation below works with UUID
-- casting (PostgreSQL implicitly casts UUID → text for ltree labels).
ALTER TABLE "account" ADD CONSTRAINT "account_path_tenant_root_prefix_chk"
    CHECK (subpath("path", 0, 1)::text = replace("tenant_root_id"::text, '-', '_'));

-- Requirement 2.2 — `depth = nlevel(path)` on every write. A BEFORE trigger
-- keeps the denormalized column in lockstep with `path` without trusting
-- application code.
CREATE OR REPLACE FUNCTION account_sync_depth() RETURNS trigger AS $$
BEGIN
    NEW.depth := nlevel(NEW.path);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER account_sync_depth_trigger
BEFORE INSERT OR UPDATE OF path ON "account"
FOR EACH ROW EXECUTE FUNCTION account_sync_depth();

-- Requirement 2.6 — moving an account under one of its own descendants is
-- forbidden. We detect it as "new path is a descendant of the old path when
-- the id changed parentage". Raised as a typed `P0001` exception so the
-- repository layer can map it to `HIERARCHY_CYCLE_FORBIDDEN`.
CREATE OR REPLACE FUNCTION account_prevent_cycle() RETURNS trigger AS $$
BEGIN
    IF NEW.path <> OLD.path AND NEW.path <@ OLD.path THEN
        RAISE EXCEPTION 'HIERARCHY_CYCLE_FORBIDDEN: cannot move % under its own descendant', OLD.id
            USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER account_prevent_cycle_trigger
BEFORE UPDATE OF path ON "account"
FOR EACH ROW EXECUTE FUNCTION account_prevent_cycle();
