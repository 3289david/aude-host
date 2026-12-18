ALTER TABLE "nodes" ADD COLUMN IF NOT EXISTS "wg_public_key" text;--> statement-breakpoint
ALTER TABLE "nodes" ADD COLUMN IF NOT EXISTS "wg_endpoint" text;
