-- 후기: 관리자 확인 후 공개, 고객 사례(긴 이야기 · 강조)
ALTER TABLE "reviews" ADD COLUMN IF NOT EXISTS "approved" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN IF NOT EXISTS "featured" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reviews" ADD COLUMN IF NOT EXISTS "story" text;--> statement-breakpoint
-- 예전에 이미 공개돼 있던 후기는 그대로 공개
UPDATE "reviews" SET "approved" = true WHERE "hidden" = false;
