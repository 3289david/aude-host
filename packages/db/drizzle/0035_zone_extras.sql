-- 도메인 보안 · 리디렉션 · 상태 확인 설정 (Cloudflare 규칙을 만들 원본)
ALTER TABLE "dns_zones" ADD COLUMN IF NOT EXISTS "extras" jsonb DEFAULT '{}'::jsonb NOT NULL;
