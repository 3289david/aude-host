ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "phone_enc" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "admin_note" text;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "broadcasts" (
  "id" text PRIMARY KEY NOT NULL,
  "created_by" text,
  "title" text NOT NULL,
  "body" text NOT NULL,
  "channels" text[] DEFAULT '{}' NOT NULL,
  "audience" jsonb NOT NULL,
  "ad" boolean DEFAULT false NOT NULL,
  "status" text DEFAULT 'SENDING' NOT NULL,
  "cursor" text,
  "total" integer DEFAULT 0 NOT NULL,
  "done" integer DEFAULT 0 NOT NULL,
  "counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "broadcasts_status" ON "broadcasts" ("status");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "admin_mails" (
  "id" text PRIMARY KEY NOT NULL,
  "folder" text DEFAULT 'inbox' NOT NULL,
  "from_addr" text NOT NULL,
  "from_name" text,
  "to_addr" text NOT NULL,
  "subject" text NOT NULL,
  "text" text DEFAULT '' NOT NULL,
  "message_id" text,
  "user_id" text,
  "read" boolean DEFAULT false NOT NULL,
  "replied_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_mails_list" ON "admin_mails" ("folder","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "admin_mails_mid" ON "admin_mails" ("message_id");
