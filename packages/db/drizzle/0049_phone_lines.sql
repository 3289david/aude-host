CREATE TABLE IF NOT EXISTS "phone_lines" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "phone_hash" text,
  "phone_last4" text,
  "label" text NOT NULL,
  "verify_hash" text,
  "verify_until" timestamp with time zone,
  "verified_at" timestamp with time zone,
  "enabled" boolean DEFAULT true NOT NULL,
  "perms" jsonb NOT NULL,
  "server_ids" jsonb,
  "confirm" boolean DEFAULT true NOT NULL,
  "default_server_id" text,
  "pending" jsonb,
  "last_used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "phone_lines_phone" ON "phone_lines" ("phone_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "phone_lines_user" ON "phone_lines" ("user_id");--> statement-breakpoint
ALTER TABLE "phone_calls" ADD COLUMN IF NOT EXISTS "line_id" text;--> statement-breakpoint
ALTER TABLE "phone_calls" ADD COLUMN IF NOT EXISTS "detail" text;--> statement-breakpoint
INSERT INTO "phone_lines" ("id", "user_id", "phone_hash", "phone_last4", "label", "verified_at", "enabled", "perms")
  SELECT gen_random_uuid()::text, "user_id", "phone_hash", "phone_last4", '내 휴대폰', "created_at", "enabled", '{"view":true,"power":true,"console":false,"backup":false}'::jsonb
  FROM "phone_access" ON CONFLICT DO NOTHING;--> statement-breakpoint
DROP TABLE IF EXISTS "phone_access";
