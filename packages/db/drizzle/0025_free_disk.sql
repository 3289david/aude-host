-- 저장공간은 모든 서버 20GB (100GB 까지 무료 증설): 무료 앱 서버도 20GB 로
UPDATE "plans" SET "disk_mb" = 20480 WHERE "is_free" = true AND "disk_mb" < 20480;
