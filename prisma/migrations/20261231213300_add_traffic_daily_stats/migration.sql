CREATE TABLE IF NOT EXISTS "ordering"."traffic_daily_stats" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "stat_date" DATE NOT NULL,
    "device_type" VARCHAR(16) NOT NULL,
    "event_type" VARCHAR(16) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "traffic_daily_stats_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "traffic_daily_stats_stat_date_device_type_event_type_key"
ON "ordering"."traffic_daily_stats"("stat_date", "device_type", "event_type");

CREATE INDEX IF NOT EXISTS "traffic_daily_stats_stat_date_idx"
ON "ordering"."traffic_daily_stats"("stat_date");
