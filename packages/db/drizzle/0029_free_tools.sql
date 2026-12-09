-- 무료 도구: 이메일 주소 · 가동 감시 · 짧은 링크
CREATE TABLE IF NOT EXISTS "email_aliases" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"local" text NOT NULL,
	"base" text NOT NULL,
	"destination" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"cf_rule_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "email_alias_unique" ON "email_aliases" ("local","base");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "email_alias_user_idx" ON "email_aliases" ("user_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "monitors" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"target" text NOT NULL,
	"discord_webhook" text,
	"email_alert" boolean DEFAULT true NOT NULL,
	"state" text DEFAULT 'unknown' NOT NULL,
	"fail_count" integer DEFAULT 0 NOT NULL,
	"last_latency_ms" integer,
	"last_error" text,
	"last_checked_at" timestamp with time zone,
	"last_change_at" timestamp with time zone,
	"daily" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "monitors_user_idx" ON "monitors" ("user_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "short_links" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"slug" text NOT NULL UNIQUE,
	"target" text NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	"disabled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "short_links_user_idx" ON "short_links" ("user_id");
