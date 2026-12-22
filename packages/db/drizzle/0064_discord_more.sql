-- 디스코드 활동 점수 (결제 포인트와 따로). 채팅 · 출석 · 초대로 쌓고 할인 쿠폰으로 바꾼다
CREATE TABLE IF NOT EXISTS "discord_activity" (
  "discord_id" text PRIMARY KEY NOT NULL,
  "score" integer DEFAULT 0 NOT NULL,
  "total" integer DEFAULT 0 NOT NULL,
  "invites" integer DEFAULT 0 NOT NULL,
  "streak" integer DEFAULT 0 NOT NULL,
  "last_attend" text,
  "last_chat_at" timestamp with time zone,
  "day" text,
  "day_chat" integer DEFAULT 0 NOT NULL,
  "invited_by" text,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
-- 문의 분류 · 우선순위 (AI 가 정하고 운영진이 바꿀 수 있다)
ALTER TABLE "support_tickets" ADD COLUMN IF NOT EXISTS "category" text;--> statement-breakpoint
ALTER TABLE "support_tickets" ADD COLUMN IF NOT EXISTS "priority" text;--> statement-breakpoint
-- 예약 발송: 이 시각이 지나야 보낸다
ALTER TABLE "broadcasts" ADD COLUMN IF NOT EXISTS "send_at" timestamp with time zone;
