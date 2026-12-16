DROP TABLE IF EXISTS "zone_ddns";--> statement-breakpoint
ALTER TABLE "dns_zones" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
UPDATE "dns_zones" SET "verified_at" = now() WHERE "status" = 'ACTIVE' OR "purchased";--> statement-breakpoint
CREATE TABLE "domain_claims" ("id" text PRIMARY KEY NOT NULL, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade, "workspace_id" text REFERENCES "workspaces"("id") ON DELETE cascade, "name" text NOT NULL, "token" text NOT NULL, "email_hash" text, "email_to" text, "email_expires_at" timestamp with time zone, "expires_at" timestamp with time zone NOT NULL, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "domain_claims_user_name" ON "domain_claims" ("user_id", "name");
