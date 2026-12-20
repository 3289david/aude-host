CREATE TABLE IF NOT EXISTS "backup_runs" (
  "id" text PRIMARY KEY NOT NULL,
  "trigger" text DEFAULT 'auto' NOT NULL,
  "status" text DEFAULT 'QUEUED' NOT NULL,
  "steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "bytes" bigint DEFAULT 0 NOT NULL,
  "error" text,
  "requested_by" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "backup_runs_created" ON "backup_runs" ("created_at");
