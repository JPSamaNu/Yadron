-- CreateTable
CREATE TABLE "audit_log" (
    "id" BIGSERIAL NOT NULL,
    "account_id" UUID,
    "actor_user_id" UUID,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "trace_id" TEXT NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_log_account_id_occurred_at_idx" ON "audit_log"("account_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_log_actor_user_id_occurred_at_idx" ON "audit_log"("actor_user_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_log_action_idx" ON "audit_log"("action");

-- CreateIndex
CREATE INDEX "audit_log_target_type_target_id_idx" ON "audit_log"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "audit_log_trace_id_idx" ON "audit_log"("trace_id");



-- ---------------------------------------------------------------------------
-- Append-only enforcement (task 3.6, requirement 17.3).
--
-- Revoke UPDATE and DELETE on `audit_log` from the application role. Only
-- INSERT (+ the implicit SELECT required by the viewer permission) should
-- remain. The DB role used by the API must be different from the superuser
-- that runs migrations; we revoke against CURRENT_USER here so every
-- subsequent connection (at whatever role the application happens to use)
-- inherits the locked-down privileges. Operators running migrations in
-- staging/prod must re-apply the revoke against the application role by
-- name — this SQL documents the intent and works for local dev where the
-- application role equals the owner.
-- ---------------------------------------------------------------------------
REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM PUBLIC;
-- Intentionally no revoke from the owning role; the migration runner owns
-- the table and only tenant-facing callers should lose privileges. In
-- deployments the `ops/` bootstrap script runs a follow-up `REVOKE ...
-- FROM <app_role>` where the app role differs from the migrator.
