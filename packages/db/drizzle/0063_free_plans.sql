-- 무료: 마크 1개 (2코어 · 2GB · 20GB) 또는 작은 서버 2개 (0.5 vCPU · 512MB · 20GB). 이미 만든 서버의 사양은 그대로 둔다
UPDATE "plans" SET "memory_mb" = 2048, "cpu_percent" = 200, "disk_mb" = 20480 WHERE "is_free" = true AND "category" = 'MINECRAFT';--> statement-breakpoint
UPDATE "plans" SET "memory_mb" = 512, "cpu_percent" = 50, "disk_mb" = 20480 WHERE "is_free" = true AND "category" <> 'MINECRAFT';--> statement-breakpoint
-- 무료 웹호스팅: 우리 무료 주소(FREE_SITE_BASE)로 여는 사이트는 도메인(zone)이 없다
ALTER TABLE "bucket_sites" ALTER COLUMN "zone_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "bucket_sites" ADD COLUMN IF NOT EXISTS "free" boolean DEFAULT false NOT NULL;
