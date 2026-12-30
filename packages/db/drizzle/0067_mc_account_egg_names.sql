ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mc_uuid" text;--> statement-breakpoint
-- 템플릿 이름 뒤의 generic 지우기 (nodejs generic → Node.js)
UPDATE "eggs" SET "name" = btrim(regexp_replace("name", '[[:space:]_(-]*generic[)]?[[:space:]]*$', '', 'i')) WHERE "name" ~* '[[:space:]_(-]generic[)]?[[:space:]]*$';--> statement-breakpoint
UPDATE "eggs" SET "name" = CASE lower("name") WHEN 'nodejs' THEN 'Node.js' WHEN 'node.js' THEN 'Node.js' WHEN 'node' THEN 'Node.js' WHEN 'python' THEN 'Python' WHEN 'bun' THEN 'Bun' WHEN 'java' THEN 'Java' ELSE "name" END WHERE lower("name") IN ('nodejs', 'node.js', 'node', 'python', 'bun', 'java');
