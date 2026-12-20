ALTER TABLE "phone_lines" ADD COLUMN IF NOT EXISTS "channel" text DEFAULT 'sms' NOT NULL;--> statement-breakpoint
ALTER TABLE "phone_lines" ADD COLUMN IF NOT EXISTS "chat_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "phone_lines_chat" ON "phone_lines" ("channel","chat_id") WHERE "chat_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "remote" jsonb DEFAULT '{}'::jsonb NOT NULL;
