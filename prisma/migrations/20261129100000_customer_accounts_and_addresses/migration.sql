-- CreateTable: identity.customer_addresses
CREATE TABLE IF NOT EXISTS "identity"."customer_addresses" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "label" VARCHAR(60) NOT NULL DEFAULT 'Nhà riêng',
  "recipient_name" VARCHAR(120) NOT NULL,
  "recipient_phone" VARCHAR(30) NOT NULL,
  "address" TEXT NOT NULL,
  "province" VARCHAR(100) NOT NULL DEFAULT 'TP. Hồ Chí Minh',
  "district" VARCHAR(100) NOT NULL,
  "ward" VARCHAR(100) NOT NULL,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "customer_addresses_user_id_is_default_idx"
  ON "identity"."customer_addresses"("user_id", "is_default");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'customer_addresses_user_id_fkey'
  ) THEN
    ALTER TABLE "identity"."customer_addresses"
      ADD CONSTRAINT "customer_addresses_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AlterTable: ordering.orders (optional link to registered customer)
ALTER TABLE "ordering"."orders"
  ADD COLUMN IF NOT EXISTS "user_id" UUID;

CREATE INDEX IF NOT EXISTS "orders_user_id_created_at_idx"
  ON "ordering"."orders"("user_id", "created_at");
