ALTER TABLE "attendance" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "level_roles" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "promo_submissions" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "promo_tasks" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "role_shop_items" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shop_items" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shop_purchases" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "upgrade_vouchers" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "attendance" CASCADE;--> statement-breakpoint
DROP TABLE "level_roles" CASCADE;--> statement-breakpoint
DROP TABLE "promo_submissions" CASCADE;--> statement-breakpoint
DROP TABLE "promo_tasks" CASCADE;--> statement-breakpoint
DROP TABLE "role_shop_items" CASCADE;--> statement-breakpoint
DROP TABLE "shop_items" CASCADE;--> statement-breakpoint
DROP TABLE "shop_purchases" CASCADE;--> statement-breakpoint
DROP TABLE "upgrade_vouchers" CASCADE;--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_referral_code_unique";--> statement-breakpoint
ALTER TABLE "surveys" DROP COLUMN "reward";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "lifetime_points";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "level";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "ai_credits";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "referral_code";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "referred_by_id";--> statement-breakpoint
DROP TYPE "public"."promo_kind";--> statement-breakpoint
DROP TYPE "public"."shop_item_kind";--> statement-breakpoint
DROP TYPE "public"."submission_status";