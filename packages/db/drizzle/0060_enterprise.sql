ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "session_max_hours" integer;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "session_idle_minutes" integer;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "trial_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN IF NOT EXISTS "trial_used_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspace_sso" ADD COLUMN IF NOT EXISTS "protocol" text DEFAULT 'oidc' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_sso" ADD COLUMN IF NOT EXISTS "saml_entry_point" text;--> statement-breakpoint
ALTER TABLE "workspace_sso" ADD COLUMN IF NOT EXISTS "saml_cert" text;--> statement-breakpoint
ALTER TABLE "workspace_sso" ADD COLUMN IF NOT EXISTS "default_role" text DEFAULT 'MEMBER' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_sso" ADD COLUMN IF NOT EXISTS "group_roles" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_sso" ALTER COLUMN "client_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_sso" ALTER COLUMN "client_secret" DROP NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_scim" (
  "workspace_id" text PRIMARY KEY NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
  "token_hash" text NOT NULL,
  "last_used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_scim_token" ON "workspace_scim" ("token_hash");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_scim_users" (
  "id" text PRIMARY KEY NOT NULL,
  "workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "external_id" text,
  "active" boolean DEFAULT true NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_scim_users_ws_user" ON "workspace_scim_users" ("workspace_id","user_id");
