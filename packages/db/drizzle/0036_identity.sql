-- Audest Identity (다른 서비스가 Audest 로 로그인) · 로그인 수단 추가 · 기업 문의 · 감사 웹훅
ALTER TYPE "email_token_type" ADD VALUE IF NOT EXISTS 'MAGIC';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "kakao_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "naver_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_kakao_id" ON "users" ("kakao_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_naver_id" ON "users" ("naver_id");--> statement-breakpoint
ALTER TABLE "login_events" ADD COLUMN IF NOT EXISTS "method" text;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "login_user_idx" ON "login_events" ("user_id","created_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_backup_codes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"code_hash" text NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "backup_codes_user" ON "user_backup_codes" ("user_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "email_changes" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"new_email" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "qr_logins" (
	"id" text PRIMARY KEY NOT NULL,
	"poll_hash" text NOT NULL,
	"number" text NOT NULL,
	"ip" text,
	"user_agent" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"user_id" text REFERENCES "users"("id") ON DELETE cascade,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "business_inquiries" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text REFERENCES "users"("id") ON DELETE set null,
	"company" text NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"message" text NOT NULL,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "workspace_webhooks" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
	"url" text NOT NULL,
	"secret" text NOT NULL,
	"last_status" integer,
	"last_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity_apps" (
	"id" text PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL REFERENCES "workspaces"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"logo_url" text,
	"brand_color" text,
	"client_id" text NOT NULL,
	"secret_hash" text,
	"redirect_uris" text[] DEFAULT '{}'::text[] NOT NULL,
	"logout_uris" text[] DEFAULT '{}'::text[] NOT NULL,
	"backchannel_uri" text,
	"scopes" text[] DEFAULT '{openid,profile,email}'::text[] NOT NULL,
	"access_mode" text DEFAULT 'MEMBERS' NOT NULL,
	"access_ttl" integer DEFAULT 3600 NOT NULL,
	"refresh_ttl" integer DEFAULT 2592000 NOT NULL,
	"sandbox" boolean DEFAULT true NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "identity_apps_client" ON "identity_apps" ("client_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "identity_apps_ws" ON "identity_apps" ("workspace_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity_app_users" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL REFERENCES "identity_apps"("id") ON DELETE cascade,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"role" text DEFAULT 'user' NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "identity_app_users_unique" ON "identity_app_users" ("app_id","user_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity_consents" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL REFERENCES "identity_apps"("id") ON DELETE cascade,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"scopes" text[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "identity_consents_unique" ON "identity_consents" ("app_id","user_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL REFERENCES "identity_apps"("id") ON DELETE cascade,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"session_id" text NOT NULL,
	"scopes" text[] NOT NULL,
	"auth_time" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "identity_grants_session" ON "identity_grants" ("session_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "identity_grants_user" ON "identity_grants" ("user_id","app_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"grant_id" text NOT NULL REFERENCES "identity_grants"("id") ON DELETE cascade,
	"kind" text NOT NULL,
	"redirect_uri" text,
	"nonce" text,
	"code_challenge" text,
	"used_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "identity_tokens_grant" ON "identity_tokens" ("grant_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "identity_tokens_exp" ON "identity_tokens" ("expires_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity_keys" (
	"kid" text PRIMARY KEY NOT NULL,
	"private_key" text NOT NULL,
	"public_jwk" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "identity_events" (
	"id" text PRIMARY KEY NOT NULL,
	"app_id" text NOT NULL REFERENCES "identity_apps"("id") ON DELETE cascade,
	"user_id" text,
	"type" text NOT NULL,
	"detail" text,
	"ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "identity_events_app" ON "identity_events" ("app_id","created_at");
