-- 디스코드 봇 언어는 Java · Node.js · Python · Rust 네 가지만 남긴다. 이미 만든 서버는 그대로 돌아간다
UPDATE "eggs" SET "variant" = CASE
  WHEN concat_ws(' ', "variant", "name") ~* 'bun|deno' THEN lower("variant")
  WHEN concat_ws(' ', "variant", "name") ~* 'rust' THEN 'rust'
  WHEN concat_ws(' ', "variant", "name") ~* 'python|discord[.]?py' THEN 'python'
  WHEN concat_ws(' ', "variant", "name") ~* 'node|javascript|typescript|discord[.]?js' THEN 'nodejs'
  WHEN concat_ws(' ', "variant", "name") ~* '\mjava' THEN 'java'
  ELSE lower("variant") END
WHERE "category" = 'DISCORD_BOT';--> statement-breakpoint
UPDATE "eggs" SET "enabled" = false WHERE "category" = 'DISCORD_BOT' AND coalesce("variant", '') NOT IN ('java', 'nodejs', 'python', 'rust');--> statement-breakpoint
-- 봇 쪽에 없는 언어는 앱 템플릿에서 가져온다
INSERT INTO "eggs" ("id", "name", "description", "category", "ptero_nest_id", "ptero_egg_id", "variant", "docker_image", "startup", "environment")
SELECT DISTINCT ON (lower(a."variant")) gen_random_uuid()::text, a."name", a."description", 'DISCORD_BOT', a."ptero_nest_id", a."ptero_egg_id", lower(a."variant"), a."docker_image", a."startup", a."environment"
FROM "eggs" a WHERE a."category" = 'APP' AND a."enabled" AND a."ptero_egg_id" IS NOT NULL AND lower(a."variant") IN ('java', 'nodejs', 'python')
  AND NOT EXISTS (SELECT 1 FROM "eggs" b WHERE b."category" = 'DISCORD_BOT' AND b."enabled" AND b."variant" = lower(a."variant"))
ORDER BY lower(a."variant"), a."created_at";--> statement-breakpoint
-- 기본 Node.js 시작 명령은 따옴표 때문에 .js 파일도 ts-node 로 켜려고 한다
UPDATE "eggs" SET "startup" = replace("startup", '== "*.js"', '== *.js') WHERE "startup" LIKE '%== "*.js"%';--> statement-breakpoint
-- Rust: 봇 템플릿 하나를 그대로 쓰고 실행 이미지와 시작 명령만 바꾼다. 램이 작아도 빌드되게 한 번에 하나씩 컴파일한다
INSERT INTO "eggs" ("id", "name", "category", "ptero_nest_id", "ptero_egg_id", "variant", "docker_image", "startup", "environment")
SELECT gen_random_uuid()::text, 'Rust', 'DISCORD_BOT', a."ptero_nest_id", a."ptero_egg_id", 'rust', 'ghcr.io/ptero-eggs/yolks:rust_latest', 'cargo run --release -j 1', a."environment"
FROM "eggs" a WHERE a."category" = 'DISCORD_BOT' AND a."enabled" AND a."ptero_egg_id" IS NOT NULL AND a."variant" IN ('nodejs', 'python')
  AND NOT EXISTS (SELECT 1 FROM "eggs" b WHERE b."category" = 'DISCORD_BOT' AND b."enabled" AND b."variant" = 'rust')
ORDER BY (a."variant" = 'nodejs') DESC, a."created_at" LIMIT 1;
--> statement-breakpoint
-- 고를 때 언어 이름으로 보이게 (같은 언어가 여러 개면 그대로 둔다)
UPDATE "eggs" e SET "name" = CASE e."variant" WHEN 'java' THEN 'Java' WHEN 'nodejs' THEN 'Node.js' WHEN 'python' THEN 'Python' ELSE 'Rust' END
WHERE e."category" = 'DISCORD_BOT' AND e."enabled" AND (SELECT count(*) FROM "eggs" b WHERE b."category" = 'DISCORD_BOT' AND b."enabled" AND b."variant" = e."variant") = 1;
