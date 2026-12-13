-- 워크스페이스(팀 · 기업) · SSO · 인증서 로그인 · 도메인(Cloudflare) · 메일 · 070 전화 관리
ALTER TYPE "order_type" ADD VALUE IF NOT EXISTS 'DOMAIN';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspaces" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"owner_id" text NOT NULL REFERENCES "users"("id"),
	"plan" text DEFAULT 'TEAM' NOT NULL,
	"sso_enforced" boolean DEFAULT false NOT NULL,
	"ip_allowlist" text[] DEFAULT '{}'::text[] NOT NULL,
	"require_2fa" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspaces_slug" ON "workspaces" ("slug");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_members" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"role" text DEFAULT 'MEMBER' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_members_unique" ON "workspace_members" ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workspace_members_user" ON "workspace_members" ("user_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_invites" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
	"email" text NOT NULL,
	"role" text DEFAULT 'MEMBER' NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" text,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_invites_token" ON "workspace_invites" ("token_hash");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_audit" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
	"actor_id" text,
	"action" text NOT NULL,
	"target" text,
	"meta" jsonb,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "workspace_audit_ws" ON "workspace_audit" ("workspace_id","created_at");--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN IF NOT EXISTS "workspace_id" text REFERENCES "workspaces"("id") ON DELETE set null;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_sso" (
	"workspace_id" text PRIMARY KEY NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
	"issuer" text NOT NULL,
	"client_id" text NOT NULL,
	"client_secret" text NOT NULL,
	"email_domain" text NOT NULL,
	"verify_token" text NOT NULL,
	"domain_verified_at" timestamp with time zone,
	"enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_sso_domain" ON "workspace_sso" ("email_domain");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_certs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"fingerprint" text NOT NULL,
	"name" text NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_certs_fp" ON "user_certs" ("fingerprint");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "dns_zones" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL REFERENCES "users"("id"),
	"workspace_id" text REFERENCES "workspaces"("id") ON DELETE set null,
	"name" text NOT NULL,
	"cf_zone_id" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"name_servers" text[] DEFAULT '{}'::text[] NOT NULL,
	"purchased" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone,
	"auto_renew" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "dns_zones_name" ON "dns_zones" ("name");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mail_domains" (
	"zone_id" text PRIMARY KEY NOT NULL REFERENCES "dns_zones"("id") ON DELETE cascade,
	"dkim_selector" text NOT NULL,
	"dkim_private" text NOT NULL,
	"dkim_public" text NOT NULL,
	"send_enabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mail_sends" (
	"id" text PRIMARY KEY NOT NULL,
	"zone_id" text NOT NULL REFERENCES "dns_zones"("id") ON DELETE cascade,
	"user_id" text,
	"from_addr" text NOT NULL,
	"to_addr" text NOT NULL,
	"subject" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mail_sends_zone" ON "mail_sends" ("zone_id","created_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "phone_access" (
	"user_id" text PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"phone_hash" text NOT NULL,
	"phone_last4" text NOT NULL,
	"pin_hash" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"failed" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "phone_access_phone" ON "phone_access" ("phone_hash");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "phone_calls" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"call_id" text,
	"action" text NOT NULL,
	"server_id" text,
	"result" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "phone_calls_user" ON "phone_calls" ("user_id","created_at");
