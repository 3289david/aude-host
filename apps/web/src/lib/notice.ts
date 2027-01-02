import { createHash } from "node:crypto";
import { z } from "zod";
import { db, t, and, isNotNull, desc } from "@aude/db";
import type { NoticeBar } from "@aude/db/schema";
import { visible } from "@/lib/blog";

/** audest.kr 주소 */
export const siteUrl = (path: string) => `${(process.env.MARKETING_URL || "").replace(/\/$/, "")}${path}`;

/** 대시보드와 홈에 보일 한 줄. days 가 null 이면 내릴 때까지 */
export const BarInput = z.object({ text: z.string().trim().max(80, "한 줄 문구는 80자까지 적을 수 있어요."), days: z.number().int().min(1).max(365).nullable() }).nullable();

export const barLive = (b: NoticeBar | null | undefined) => !!b && (!b.until || new Date(b.until) > new Date());
/** 이미 보이는 중이고 기간이 그대로면 문구만 바꾸고, 아니면 지금(예약이면 공개할 때)부터 센다 */
export function makeBar(d: z.infer<typeof BarInput>, old: NoticeBar | null | undefined, publishedAt: Date | null): NoticeBar | null {
  if (!d) return null;
  const now = new Date(), waits = publishedAt && publishedAt > now;
  if (old && barLive(old) && !waits && new Date(old.from) <= now && old.days === d.days) return { ...old, text: d.text };
  const from = waits ? publishedAt : now;
  return { text: d.text, days: d.days, from: from.toISOString(), until: d.days ? new Date(from.getTime() + d.days * 86400_000).toISOString() : null };
}

/** 지금 보여 줄 공지 하나 (가장 나중에 올린 것) */
export async function currentNotice() {
  const p = t.blogPosts;
  const rows = await db.select({ id: p.id, slug: p.slug, title: p.title, bar: p.bar }).from(p).where(and(visible("notice"), isNotNull(p.bar))).orderBy(desc(p.publishedAt)).limit(50);
  const n = rows.filter((r) => barLive(r.bar)).sort((a, b) => b.bar!.from.localeCompare(a.bar!.from))[0];
  if (!n) return null;
  const text = n.bar!.text || n.title;
  return { slug: n.slug, text, key: createHash("sha256").update(`${n.id}:${n.bar!.from}:${text}`).digest("hex").slice(0, 12) };
}
