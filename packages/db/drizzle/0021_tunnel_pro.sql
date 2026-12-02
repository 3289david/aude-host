CREATE TABLE "tunnel_joins" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tunnel_id" text NOT NULL,
	"ip" text NOT NULL,
	"blocked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tunnels" ADD COLUMN "blocked_ips" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tunnel_joins" ADD CONSTRAINT "tunnel_joins_tunnel_id_tunnels_id_fk" FOREIGN KEY ("tunnel_id") REFERENCES "public"."tunnels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tunnel_joins_idx" ON "tunnel_joins" USING btree ("tunnel_id","created_at");