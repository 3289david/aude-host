-- 무료 서버 포트: 종류와 상관없이 5개
UPDATE "plans" SET "allocations" = 5 WHERE "is_free" = true AND "allocations" < 5;
