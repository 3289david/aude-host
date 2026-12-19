CREATE TABLE IF NOT EXISTS "ddns_hosts" (
  "id" text PRIMARY KEY NOT NULL,
  "zone_id" text NOT NULL REFERENCES "dns_zones"("id") ON DELETE cascade,
  "hostname" text NOT NULL UNIQUE,
  "token_hash" text NOT NULL UNIQUE,
  "record_a" text,
  "record_aaaa" text,
  "last_ip4" text,
  "last_ip6" text,
  "last_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ddns_hosts_zone" ON "ddns_hosts" ("zone_id");
