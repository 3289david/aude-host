ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "kind" text DEFAULT 'blog' NOT NULL;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "cover" text;--> statement-breakpoint
ALTER TABLE "blog_posts" ADD COLUMN IF NOT EXISTS "pinned" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "post_images" (
  "id" text PRIMARY KEY NOT NULL,
  "mime" text NOT NULL,
  "data" text NOT NULL,
  "created_by" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "broadcasts" ADD COLUMN IF NOT EXISTS "look" jsonb;
