CREATE TYPE "public"."shield_mode" AS ENUM('CLOUDFLARE', 'GATEWAY', 'AGENT', 'PRIVATE');--> statement-breakpoint
CREATE TABLE "shield_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"server_id" text,
	"gateway_id" text,
	"kind" text NOT NULL,
	"ip" text,
	"count" integer DEFAULT 1 NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shield_gateways" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"region" text,
	"public_ip" text NOT NULL,
	"token_hash" text NOT NULL,
	"role" text DEFAULT 'gateway' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"last_seen_at" timestamp with time zone,
	"stats" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shield_ip_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"server_id" text,
	"cidr" text NOT NULL,
	"action" text NOT NULL,
	"reason" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shield_policies" (
	"server_id" text PRIMARY KEY NOT NULL,
	"mode" "shield_mode" NOT NULL,
	"profile" text NOT NULL,
	"settings" jsonb NOT NULL,
	"gateway_id" text,
	"ports" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shield_events" ADD CONSTRAINT "shield_events_server_id_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."servers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shield_ip_rules" ADD CONSTRAINT "shield_ip_rules_server_id_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."servers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shield_policies" ADD CONSTRAINT "shield_policies_server_id_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."servers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shield_ev_server_idx" ON "shield_events" USING btree ("server_id","created_at");--> statement-breakpoint
CREATE INDEX "shield_ev_time_idx" ON "shield_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "shield_ip_server_idx" ON "shield_ip_rules" USING btree ("server_id");