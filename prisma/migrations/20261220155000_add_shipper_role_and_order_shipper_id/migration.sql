-- AlterEnum
ALTER TYPE "identity"."UserRole" ADD VALUE IF NOT EXISTS 'SHIPPER';

-- AlterTable
ALTER TABLE "ordering"."orders" ADD COLUMN IF NOT EXISTS "shipper_id" UUID;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "orders_shipper_id_status_idx" ON "ordering"."orders"("shipper_id", "status");
