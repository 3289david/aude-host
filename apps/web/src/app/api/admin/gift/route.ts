import { z } from "zod";
import { db, t, sql } from "@aude/db";
import { giftTerms, launchState, setGiftTerm } from "@aude/core/launch";
import { getSwitches } from "@aude/core/switches";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body, bad } from "@/lib/http";

/** 첫 달 무료 혜택의 조건과 지금 상태 */
export const GET = route(async () => {
  await requireAdminArea("billing");
  const [terms, now, sw, [used]] = await Promise.all([giftTerms(), launchState(), getSwitches(), db.select({ n: sql<number>`count(*)::int` }).from(t.eventRewards).where(sql`${t.eventRewards.kind} = 'open-first'`)]);
  const c = terms.at(-1)!;
  return { maxKrw: c.maxKrw, until: c.until, after: c.after, on: sw.gift.on, live: now.gift, opened: !!sw.launch.at, used: used?.n ?? 0 };
});
export const POST = route(async (req) => {
  const admin = await requireAdminArea("billing");
  const b = await body(req, z.object({ maxKrw: z.number().int(), until: z.string().datetime({ offset: true }).nullable(), after: z.boolean() }));
  try { await setGiftTerm({ ...b, until: b.until ? new Date(b.until).toISOString() : null }); } catch (e) { throw bad(e instanceof Error ? e.message : "저장하지 못했어요."); }
  await logActivity({ userId: admin.id, action: "admin.gift", meta: b });
  return { ok: true };
});
