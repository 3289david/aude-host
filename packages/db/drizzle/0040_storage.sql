-- Audest Cloud 를 없애고 S3 호환 저장소로 바꾼다
DROP TABLE IF EXISTS "cloud_checks" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_monitors" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_cron_runs" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_crons" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_messages" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_queues" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_objects" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_buckets" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_secrets" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_logs" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_kv" CASCADE;--> statement-breakpoint
DROP TABLE IF EXISTS "cloud_keys" CASCADE;--> statement-breakpoint
CREATE TABLE "storage_keys" ("id" text PRIMARY KEY NOT NULL, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade, "name" text NOT NULL, "access_key" text NOT NULL, "secret" text NOT NULL, "read_only" boolean DEFAULT false NOT NULL, "buckets" text[] DEFAULT '{}' NOT NULL, "last_used_at" timestamp with time zone, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "storage_keys_access" ON "storage_keys" ("access_key");--> statement-breakpoint
CREATE INDEX "storage_keys_user" ON "storage_keys" ("user_id");--> statement-breakpoint
CREATE TABLE "storage_buckets" ("id" text PRIMARY KEY NOT NULL, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade, "name" text NOT NULL, "public" boolean DEFAULT false NOT NULL, "cors" jsonb DEFAULT '[]' NOT NULL, "expire_days" integer, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "storage_buckets_name" ON "storage_buckets" ("name");--> statement-breakpoint
CREATE INDEX "storage_buckets_user" ON "storage_buckets" ("user_id");--> statement-breakpoint
CREATE TABLE "storage_objects" ("id" text PRIMARY KEY NOT NULL, "bucket_id" text NOT NULL REFERENCES "storage_buckets"("id") ON DELETE cascade, "key" text NOT NULL, "size" bigint NOT NULL, "etag" text NOT NULL, "type" text NOT NULL, "meta" jsonb DEFAULT '{}' NOT NULL, "headers" jsonb DEFAULT '{}' NOT NULL, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "storage_objects_key" ON "storage_objects" ("bucket_id", "key" COLLATE "C");--> statement-breakpoint
CREATE TABLE "storage_uploads" ("id" text PRIMARY KEY NOT NULL, "bucket_id" text NOT NULL REFERENCES "storage_buckets"("id") ON DELETE cascade, "key" text NOT NULL, "type" text NOT NULL, "meta" jsonb DEFAULT '{}' NOT NULL, "headers" jsonb DEFAULT '{}' NOT NULL, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE INDEX "storage_uploads_bucket" ON "storage_uploads" ("bucket_id");--> statement-breakpoint
CREATE TABLE "storage_parts" ("id" text PRIMARY KEY NOT NULL, "upload_id" text NOT NULL REFERENCES "storage_uploads"("id") ON DELETE cascade, "n" integer NOT NULL, "size" bigint NOT NULL, "etag" text NOT NULL, "created_at" timestamp with time zone DEFAULT now() NOT NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "storage_parts_n" ON "storage_parts" ("upload_id","n");
