ALTER TABLE "plans" ALTER COLUMN "backups" SET DEFAULT 10;
--> statement-breakpoint
UPDATE "plans" SET "backups" = 10 WHERE "backups" < 10;
