// 홈에 보여 줄 실제 숫자. 관리자가 켜야 보인다 (숫자가 적을 땐 꺼 둘 수 있게).
import { db, t, eq, count } from "@aude/db";

export type PromoSettings = { liveStats: boolean };

export async function promoSettings(): Promise<PromoSettings> {
  const row = await db.query.siteSettings.findFirst({ where: eq(t.siteSettings.key, "promo.liveStats") }).catch(() => null);
  return { liveStats: (row?.value as { on?: boolean } | undefined)?.on === true };
}

export async function setLiveStats(on: boolean) {
  await db.insert(t.siteSettings).values({ key: "promo.liveStats", value: { on } })
    .onConflictDoUpdate({ target: t.siteSettings.key, set: { value: { on } } });
}

const g = globalThis as unknown as { __siteStats?: { at: number; v: SiteStats } };
export type SiteStats = { running: number; created: number; users: number };

/** 실제 숫자 (5분 동안 기억) */
export async function siteStats(): Promise<SiteStats> {
  if (g.__siteStats && Date.now() - g.__siteStats.at < 300_000) return g.__siteStats.v;
  const [[run], [all], [u]] = await Promise.all([
    db.select({ n: count() }).from(t.servers).where(eq(t.servers.status, "ACTIVE")),
    db.select({ n: count() }).from(t.servers),
    db.select({ n: count() }).from(t.users),
  ]);
  const v = { running: run?.n ?? 0, created: all?.n ?? 0, users: u?.n ?? 0 };
  g.__siteStats = { at: Date.now(), v };
  return v;
}

/** 홈용: 꺼져 있으면 null */
export async function publicSiteStats(): Promise<SiteStats | null> {
  return (await promoSettings()).liveStats ? siteStats() : null;
}
