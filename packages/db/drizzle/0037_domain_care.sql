-- 도메인 자동 연장은 손님이 켤 때만 (포인트가 저절로 빠지지 않게)
ALTER TABLE "dns_zones" ALTER COLUMN "auto_renew" SET DEFAULT false;--> statement-breakpoint
UPDATE "dns_zones" SET "auto_renew" = false;
