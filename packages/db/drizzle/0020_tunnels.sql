CREATE TABLE "tunnels" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"local_port" integer NOT NULL,
	"public_port" integer NOT NULL,
	"token_hash" text NOT NULL,
	"subdomain" text,
	"cf_record_ids" jsonb,
	"last_seen_at" timestamp with time zone,
	"bytes_total" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tunnels_public_port_unique" UNIQUE("public_port"),
	CONSTRAINT "tunnels_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "tunnels_subdomain_unique" UNIQUE("subdomain")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "tunnel_pro_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tunnels" ADD CONSTRAINT "tunnels_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tunnels_user_idx" ON "tunnels" USING btree ("user_id");