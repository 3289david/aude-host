ALTER TABLE "api_tokens" ADD COLUMN IF NOT EXISTS "workspace_id" text REFERENCES "workspaces"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "api_tokens" ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "api_tokens_ws" ON "api_tokens" ("workspace_id");--> statement-breakpoint
ALTER TABLE "workspace_sso" ADD COLUMN IF NOT EXISTS "auto_join" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "security_alerts" boolean DEFAULT true NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_hook_deliveries" (
  "id" text PRIMARY KEY NOT NULL,
  "hook_id" text NOT NULL REFERENCES "workspace_webhooks"("id") ON DELETE cascade,
  "event_id" text NOT NULL,
  "body" text NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "next_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_status" integer,
  "delivered_at" timestamp with time zone,
  "failed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "hook_deliveries_due" ON "workspace_hook_deliveries" ("next_at") WHERE "delivered_at" IS NULL AND "failed_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "hook_deliveries_hook" ON "workspace_hook_deliveries" ("hook_id","created_at");
