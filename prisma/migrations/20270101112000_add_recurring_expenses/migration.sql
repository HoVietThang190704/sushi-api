ALTER TABLE "ordering"."operating_expenses"
    ADD COLUMN IF NOT EXISTS "recurring_id" UUID,
    ADD COLUMN IF NOT EXISTS "billing_month" VARCHAR(7);

CREATE UNIQUE INDEX IF NOT EXISTS "operating_expenses_recurring_id_billing_month_key"
ON "ordering"."operating_expenses"("recurring_id", "billing_month");

CREATE TABLE IF NOT EXISTS "ordering"."recurring_expenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "branch_id" UUID,
    "category" VARCHAR(32) NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "billing_day" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_generated_month" VARCHAR(7),
    "note" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurring_expenses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "recurring_expenses_branch_id_is_active_idx"
ON "ordering"."recurring_expenses"("branch_id", "is_active");
