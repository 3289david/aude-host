-- 친구 초대
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "ref_code" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "referred_by" text;--> statement-breakpoint
DO $$ BEGIN ALTER TABLE "users" ADD CONSTRAINT "users_ref_code_unique" UNIQUE("ref_code"); EXCEPTION WHEN duplicate_object OR duplicate_table THEN null; END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "referrals" (
	"id" text PRIMARY KEY NOT NULL,
	"inviter_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"invitee_id" text NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE cascade,
	"status" text DEFAULT 'JOINED' NOT NULL,
	"inviter_coupon" text,
	"invitee_coupon" text,
	"rewarded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "referrals_inviter_idx" ON "referrals" ("inviter_id");
