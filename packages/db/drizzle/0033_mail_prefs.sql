-- 받을 알림 메일 고르기 (없는 키는 받음)
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "mail_prefs" jsonb DEFAULT '{}'::jsonb NOT NULL;
