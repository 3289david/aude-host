CREATE TABLE "link_hosts" ("zone_id" text PRIMARY KEY NOT NULL REFERENCES "dns_zones"("id") ON DELETE cascade, "hostname" text NOT NULL, "record_id" text, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "link_hosts_host" ON "link_hosts" ("hostname");--> statement-breakpoint
CREATE TABLE "domain_links" ("id" text PRIMARY KEY NOT NULL, "zone_id" text NOT NULL REFERENCES "dns_zones"("id") ON DELETE cascade, "slug" text NOT NULL, "url" text NOT NULL, "clicks" integer DEFAULT 0 NOT NULL, "last_at" timestamp with time zone, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "domain_links_zone_slug" ON "domain_links" ("zone_id", "slug");--> statement-breakpoint
CREATE TABLE "link_days" ("link_id" text NOT NULL REFERENCES "domain_links"("id") ON DELETE cascade, "day" text NOT NULL, "clicks" integer DEFAULT 0 NOT NULL, PRIMARY KEY ("link_id", "day"));--> statement-breakpoint
CREATE TABLE "domain_forms" ("id" text PRIMARY KEY NOT NULL, "zone_id" text NOT NULL REFERENCES "dns_zones"("id") ON DELETE cascade, "name" text NOT NULL, "notify" boolean DEFAULT true NOT NULL, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE INDEX "domain_forms_zone" ON "domain_forms" ("zone_id");--> statement-breakpoint
CREATE TABLE "form_entries" ("id" text PRIMARY KEY NOT NULL, "form_id" text NOT NULL REFERENCES "domain_forms"("id") ON DELETE cascade, "data" json NOT NULL, "read" boolean DEFAULT false NOT NULL, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE INDEX "form_entries_form" ON "form_entries" ("form_id", "created_at");
