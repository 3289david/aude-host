CREATE TABLE "bucket_sites" ("id" text PRIMARY KEY NOT NULL, "zone_id" text NOT NULL REFERENCES "dns_zones"("id") ON DELETE cascade, "bucket_id" text NOT NULL REFERENCES "storage_buckets"("id") ON DELETE cascade, "hostname" text NOT NULL, "prefix" text DEFAULT '' NOT NULL, "spa" boolean DEFAULT false NOT NULL, "record_id" text, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "bucket_sites_host" ON "bucket_sites" ("hostname");--> statement-breakpoint
CREATE INDEX "bucket_sites_bucket" ON "bucket_sites" ("bucket_id");--> statement-breakpoint
CREATE TABLE "zone_ddns" ("id" text PRIMARY KEY NOT NULL, "zone_id" text NOT NULL REFERENCES "dns_zones"("id") ON DELETE cascade, "hostname" text NOT NULL, "key_hash" text NOT NULL, "last_ip" text, "last_at" timestamp with time zone, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "zone_ddns_host" ON "zone_ddns" ("hostname");--> statement-breakpoint
CREATE UNIQUE INDEX "zone_ddns_key" ON "zone_ddns" ("key_hash");
