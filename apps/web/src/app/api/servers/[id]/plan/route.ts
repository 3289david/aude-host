import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { quote, createOrder } from "@aude/core/billing";
import { route, requireServer, body } from "@/lib/http";

/** 변경 가능한 플랜과 차액 */
export const GET = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "billing");
  const plans = await db.select().from(t.plans).where(and(eq(t.plans.category, a.server.category), eq(t.plans.backend, a.server.backend), eq(t.plans.active, true)));
  const out = [];
  for (const p of plans) {
    if (p.id === a.server.planId) continue;
    out.push({ id: p.id, name: p.name, memoryMb: p.memoryMb, diskMb: p.diskMb, cpuPercent: p.cpuPercent, priceKrw: p.priceKrw, isFree: p.isFree, cost: await quote(a.user.id, "UPGRADE", { serverId: id, newPlanId: p.id }).catch(() => null) });
  }
  return out;
});

/** 플랜 변경 주문. 차액 0(다운그레이드)이면 즉시 적용 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "billing");
  const b = await body(req, z.object({ planId: z.string(), method: z.enum(["BANK_TRANSFER", "CRYPTO", "POINTS", "GROBLE"]).default("BANK_TRANSFER"), couponCode: z.string().optional(), depositorName: z.string().optional() }));
  const o = await createOrder({ userId: a.server.ownerId === a.user.id ? a.user.id : a.server.ownerId, type: "UPGRADE", method: b.method, payload: { serverId: id, newPlanId: b.planId }, couponCode: b.couponCode, depositorName: b.depositorName });
  return { orderId: o.id, status: o.status };
});
