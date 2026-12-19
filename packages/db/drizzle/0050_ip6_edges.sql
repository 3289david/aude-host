CREATE TABLE IF NOT EXISTS "ip6_edges" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "secret" text NOT NULL,
  "host" text NOT NULL,
  "port" integer DEFAULT 51821 NOT NULL,
  "public_key" text,
  "last_seen_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "ip6_prefixes" ADD COLUMN IF NOT EXISTS "edge_id" text;--> statement-breakpoint
ALTER TABLE "nodes" ADD COLUMN IF NOT EXISTS "ip6_up_key" text;--> statement-breakpoint
ALTER TABLE "nodes" ADD COLUMN IF NOT EXISTS "ip6_up_at" timestamp with time zone;
