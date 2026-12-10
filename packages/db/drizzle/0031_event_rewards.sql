-- 이벤트 보상 (사람마다 종류별로 한 번)
CREATE TABLE IF NOT EXISTS "event_rewards" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"kind" text NOT NULL,
	"coupon_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "event_rewards_user_kind" ON "event_rewards" ("user_id","kind");--> statement-breakpoint
-- 친구 초대 쿠폰을 지금 파는 유료 서버(사양) 주문에도 쓸 수 있게
UPDATE "coupons" SET "applies_to" = ARRAY['NEW_SERVER','RENEWAL','UPGRADE','POOL','POOL_RENEWAL','POOL_UPGRADE']::order_type[] WHERE "owner_user_id" IS NOT NULL AND "code" LIKE 'INV-%';
