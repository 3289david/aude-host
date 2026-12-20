ALTER TABLE "storage_buckets" ADD COLUMN IF NOT EXISTS "workspace_id" text REFERENCES "workspaces"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "storage_keys" ADD COLUMN IF NOT EXISTS "workspace_id" text REFERENCES "workspaces"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "storage_buckets_ws" ON "storage_buckets" ("workspace_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "storage_keys_ws" ON "storage_keys" ("workspace_id");--> statement-breakpoint
ALTER TABLE "storage_accounts" DROP CONSTRAINT IF EXISTS "storage_accounts_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "storage_accounts" DROP CONSTRAINT IF EXISTS "storage_accounts_user_id_fkey";--> statement-breakpoint
ALTER TABLE "storage_accounts" RENAME COLUMN "user_id" TO "scope";
