import { z } from "zod";
import { db, t } from "@aude/db";
import { promoSettings, setLiveStats, siteStats } from "@aude/core/siteStats";
import { referralConfig } from "@aude/core/referral";
import { route, requireAdminArea, body } from "@/lib/http";

/** 관리자: 홍보 설정 (홈 실시간 숫자 · 친구 초대 쿠폰) */
export const GET = route(async () => {
  await requireAdminArea("promo");
  const [s, stats, referral] = await Promise.all([promoSettings(), siteStats(), referralConfig()]);
  return { ...s, stats, referral };
});

export const PUT = route(async (req) => {
  await requireAdminArea("promo");
  const b = await body(req, z.object({
    liveStats: z.boolean().optional(),
    referral: z.object({ percent: z.number().int().min(1).max(100), days: z.number().int().min(1).max(365), monthlyCap: z.number().int().min(0).max(1000) }).optional(),
  }));
  if (b.liveStats !== undefined) await setLiveStats(b.liveStats);
  if (b.referral) await db.insert(t.siteSettings).values({ key: "promo.referral", value: b.referral }).onConflictDoUpdate({ target: t.siteSettings.key, set: { value: b.referral } });
  return { ok: true };
});
