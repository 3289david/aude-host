CREATE TABLE "discord_guild_links" (
	"id" text PRIMARY KEY NOT NULL,
	"guild_id" text NOT NULL,
	"server_id" text NOT NULL,
	"channel_id" text,
	"message_id" text,
	"added_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN "features" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "discord_guild_links" ADD CONSTRAINT "discord_guild_links_server_id_servers_id_fk" FOREIGN KEY ("server_id") REFERENCES "public"."servers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discord_guild_links" ADD CONSTRAINT "discord_guild_links_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dgl_guild_server_uq" ON "discord_guild_links" USING btree ("guild_id","server_id");--> statement-breakpoint
CREATE INDEX "dgl_guild_idx" ON "discord_guild_links" USING btree ("guild_id");