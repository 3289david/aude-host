ALTER TYPE "public"."order_type" ADD VALUE 'POOL';--> statement-breakpoint
ALTER TYPE "public"."order_type" ADD VALUE 'POOL_RENEWAL';--> statement-breakpoint
CREATE TABLE "resource_pools" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"memory_mb" integer NOT NULL,
	"disk_mb" integer NOT NULL,
	"cpu_percent" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "servers" ADD COLUMN "pool_id" text;--> statement-breakpoint
ALTER TABLE "resource_pools" ADD CONSTRAINT "resource_pools_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pools_owner_idx" ON "resource_pools" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "servers" ADD CONSTRAINT "servers_pool_id_resource_pools_id_fk" FOREIGN KEY ("pool_id") REFERENCES "public"."resource_pools"("id") ON DELETE no action ON UPDATE no action;