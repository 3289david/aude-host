-- 마크 서버 포트: 무료 2개, 유료(따로 산 요금제) 100개
UPDATE "plans" SET "allocations" = 2 WHERE "category" = 'MINECRAFT' AND "is_free" = true AND "allocations" < 2;
--> statement-breakpoint
UPDATE "plans" SET "allocations" = 100 WHERE "category" = 'MINECRAFT' AND "is_free" = false AND "allocations" < 100;
