import { z } from "zod";
import { db, t, eq, desc } from "@aude/db";
import { makeCoupon } from "@aude/core/events";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body, bad, notFound } from "@/lib/http";

/** 최근 쿠폰 300개와 주인 */
export const GET = route(async () => {
  await requireAdminArea("billing");
  const rows = await db.select({ c: t.coupons, owner: t.users.email }).from(t.coupons).leftJoin(t.users, eq(t.users.id, t.coupons.ownerUserId)).orderBy(desc(t.coupons.createdAt)).limit(300);
  return rows.map(({ c, owner }) => ({ ...c, owner }));
});
export const POST = route(async (req) => {
  const admin = await requireAdminArea("billing");
  const b = await body(req, z.discriminatedUnion("do", [
    z.object({ do: z.literal("make"), percent: z.number().int().nullable(), amount: z.number().int().min(1).max(1_000_000).nullable(), uses: z.array(z.enum(["new", "renew", "upgrade"])).max(3), minAmount: z.number().int().min(0).max(1_000_000), days: z.number().int().min(1).max(730).nullable(), code: z.string().max(30).optional(), maxUses: z.number().int().min(1).max(1_000_000).nullable().optional(), perUser: z.number().int().min(1).max(100).optional(), emails: z.array(z.string().max(320)).max(200, "한 번에 200명까지 줄 수 있어요.").optional() }),
    z.object({ do: z.literal("end"), id: z.string().max(60) }),
  ]));
  if (b.do === "end") {
    const [c] = await db.update(t.coupons).set({ expiresAt: new Date() }).where(eq(t.coupons.id, b.id)).returning({ code: t.coupons.code });
    if (!c) throw notFound("쿠폰을 찾을 수 없어요.");
    await logActivity({ userId: admin.id, action: "admin.coupon.end", meta: { code: c.code } });
    return { ok: true };
  }
  const { do: _, ...d } = b;
  let r; try { r = await makeCoupon(d); } catch (e) { throw bad(e instanceof Error ? e.message : "만들지 못했어요."); }
  await logActivity({ userId: admin.id, action: "admin.coupon.create", meta: { ...d, made: r.made } });
  return r;
});
