-- 무료 서버 사양: 마인크래프트 4GB · 4코어, 앱(디스코드 봇 · 웹사이트 · 데이터베이스) 1GB · 1코어
UPDATE "plans" SET "memory_mb" = 4096, "cpu_percent" = 400, "disk_mb" = 20480 WHERE "is_free" = true AND "category" = 'MINECRAFT';--> statement-breakpoint
UPDATE "plans" SET "memory_mb" = 1024, "cpu_percent" = 100, "disk_mb" = 10240 WHERE "is_free" = true AND "category" IN ('DISCORD_BOT', 'APP', 'DATABASE');--> statement-breakpoint
INSERT INTO "plans" ("id", "slug", "name", "category", "backend", "memory_mb", "disk_mb", "cpu_percent", "price_krw", "is_free", "active", "sort_order")
SELECT gen_random_uuid()::text, 'free-' || lower(c.cat), '무료', c.cat::server_category, 'PTERODACTYL'::node_backend, c.mem, c.disk, c.cpu, 0, true, true, 0
FROM (VALUES ('MINECRAFT', 4096, 20480, 400), ('DISCORD_BOT', 1024, 10240, 100), ('APP', 1024, 10240, 100), ('DATABASE', 1024, 10240, 100)) AS c(cat, mem, disk, cpu)
WHERE NOT EXISTS (SELECT 1 FROM "plans" p WHERE p."is_free" = true AND p."category" = c.cat::server_category)
ON CONFLICT ("slug") DO NOTHING;
