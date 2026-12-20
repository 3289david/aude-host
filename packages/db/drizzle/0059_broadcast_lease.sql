ALTER TABLE "broadcasts" ADD COLUMN IF NOT EXISTS "lease_until" timestamp with time zone;
