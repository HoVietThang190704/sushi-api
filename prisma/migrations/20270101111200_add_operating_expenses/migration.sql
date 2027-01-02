CREATE TABLE IF NOT EXISTS "ordering"."operating_expenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "branch_id" UUID,
    "category" VARCHAR(32) NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "expense_date" DATE NOT NULL,
    "note" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operating_expenses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "operating_expenses_expense_date_idx"
ON "ordering"."operating_expenses"("expense_date");

CREATE INDEX IF NOT EXISTS "operating_expenses_branch_id_expense_date_idx"
ON "ordering"."operating_expenses"("branch_id", "expense_date");
