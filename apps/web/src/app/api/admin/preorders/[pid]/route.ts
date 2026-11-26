import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { fulfillOrder } from "@aude/core/billing";
import { provisionServer } from "@aude/core/provisioning";
import { route, requireAdminArea, body, notFound } from "@/lib/http";

/** 수동 이행: 노드를 지정해 강제 생성하거나 일반 이행 재시도 */
export const POST = route<{ pid: string }>(async (req, { pid }) => {
  await requireAdminArea("billing");
  const b = await body(req, z.object({ nodeId: z.string().optional(), cancel: z.boolean().optional() }));
  const p = await db.query.preorders.findFirst({ where: eq(t.preorders.id, pid) });
  if (!p) throw notFound();
  if (b.cancel) { await db.update(t.preorders).set({ status: "CANCELLED" }).where(eq(t.preorders.id, pid)); return { ok: true }; }
  const order = await db.query.orders.findFirst({ where: eq(t.orders.id, p.orderId) });
  if (!order || order.status !== "PAID") throw notFound("결제 완료된 주문이 아닙니다.");
  if (b.nodeId) {
    const s = await provisionServer({ userId: order.userId, planId: p.planId, name: order.payload.serverName ?? "My Server", eggId: order.payload.eggId, presetId: order.payload.presetId, nodeId: b.nodeId });
    await db.update(t.preorders).set({ status: "FULFILLED", fulfilledAt: new Date() }).where(eq(t.preorders.id, pid));
    await db.update(t.orders).set({ status: "FULFILLED", fulfilledAt: new Date(), payload: { ...order.payload, serverId: s.id } }).where(eq(t.orders.id, order.id));
    return { serverId: s.id };
  }
  return fulfillOrder(order.id);
});
