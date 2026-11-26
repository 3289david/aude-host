import { z } from "zod";
import { db, t, eq } from "@aude/db";
import { markPaid, fulfillOrder } from "@aude/core/billing";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body } from "@/lib/http";

export const POST = route<{ oid: string }>(async (req, { oid }) => {
  const u = await requireAdminArea("billing");
  const b = await body(req, z.object({ action: z.enum(["markPaid", "fulfill", "cancel", "note"]), note: z.string().max(500).optional() }));
  let r: unknown = null;
  if (b.action === "markPaid") r = await markPaid(oid, `admin:${u.email}`);
  else if (b.action === "fulfill") r = await fulfillOrder(oid);
  else if (b.action === "cancel") await db.update(t.orders).set({ status: "CANCELLED" }).where(eq(t.orders.id, oid));
  if (b.note !== undefined) await db.update(t.orders).set({ adminNote: b.note }).where(eq(t.orders.id, oid));
  await logActivity({ userId: u.id, action: `admin.order.${b.action}`, meta: { oid, note: b.note } });
  return r ?? { ok: true };
});
