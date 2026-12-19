ALTER TABLE "servers" ADD COLUMN IF NOT EXISTS "mc_eula_at" timestamp with time zone;--> statement-breakpoint
UPDATE "servers" SET "mc_eula_at" = "created_at" WHERE "category" = 'MINECRAFT' AND "mc_eula_at" IS NULL;
