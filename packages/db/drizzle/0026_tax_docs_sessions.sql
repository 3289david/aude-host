-- 로그인 기기 목록: 마지막으로 쓴 때
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "last_seen_at" timestamp with time zone;--> statement-breakpoint
-- 세금 증빙 (현금영수증 · 세금계산서)
DO $$ BEGIN CREATE TYPE "public"."tax_doc_kind" AS ENUM('CASH_RECEIPT', 'TAX_INVOICE'); EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
DO $$ BEGIN CREATE TYPE "public"."tax_doc_status" AS ENUM('REQUESTED', 'ISSUED', 'REJECTED'); EXCEPTION WHEN duplicate_object THEN null; END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tax_docs" (
  "id" text PRIMARY KEY NOT NULL,
  "order_id" text NOT NULL UNIQUE REFERENCES "orders"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "kind" "tax_doc_kind" NOT NULL,
  "status" "tax_doc_status" DEFAULT 'REQUESTED' NOT NULL,
  "info" jsonb NOT NULL,
  "approval_no" text,
  "note" text,
  "issued_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tax_docs_status_idx" ON "tax_docs" USING btree ("status","created_at");
