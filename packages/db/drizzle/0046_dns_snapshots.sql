DROP TABLE IF EXISTS "link_days";--> statement-breakpoint
DROP TABLE IF EXISTS "domain_links";--> statement-breakpoint
DROP TABLE IF EXISTS "link_hosts";--> statement-breakpoint
DROP TABLE IF EXISTS "form_entries";--> statement-breakpoint
DROP TABLE IF EXISTS "domain_forms";--> statement-breakpoint
UPDATE "dns_zones" SET "extras" = "extras" - 'maintenance';--> statement-breakpoint
CREATE TABLE "dns_snapshots" ("id" text PRIMARY KEY NOT NULL, "zone_id" text NOT NULL REFERENCES "dns_zones"("id") ON DELETE cascade, "hash" text NOT NULL, "records" json NOT NULL, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE INDEX "dns_snapshots_zone" ON "dns_snapshots" ("zone_id", "created_at");
