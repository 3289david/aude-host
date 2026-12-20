ALTER TABLE "servers" ADD COLUMN IF NOT EXISTS "auto_backup" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN IF NOT EXISTS "auto_backup_hour" integer;--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN IF NOT EXISTS "auto_backup_keep" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN IF NOT EXISTS "auto_backup_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN IF NOT EXISTS "auto_backup_error" text;
