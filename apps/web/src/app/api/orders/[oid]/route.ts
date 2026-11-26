import { db, t, eq, and } from "@aude/db";
import { cancelOrder } from "@aude/core/billing";
import { route, requireUser, notFound } from "@/lib/http";

const REF_OK = /^[A-Za-z0-9\-_.:=~]{1,128}$/;
function grobleUrl(orderId: string): string | null {
  const base = process.env.GROBLE_CHECKOUT_URL;
  if (!base) return null;
  if (base.includes("{orderId}")) return base.replace("{orderId}", orderId);
  if (!REF_OK.test(orderId)) return base;
  return `${base}${base.includes("?") ? "&" : "?"}ref=${encodeURIComponent(orderId)}`;
}

export const GET = route<{ oid: string }>(async (_req, { oid }) => {
  const u = await requireUser();
  const o = await db.query.orders.findFirst({ where: and(eq(t.orders.id, oid), eq(t.orders.userId, u.id)), with: { crypto: true } });
  if (!o) throw notFound();
  const banks = o.method === "BANK_TRANSFER" ? await db.select().from(t.bankAccounts).where(eq(t.bankAccounts.active, true)) : [];
  const preorder = await db.query.preorders.findFirst({ where: eq(t.preorders.orderId, oid) });
  return {
    ...o, banks: banks.map((b) => ({ bankName: b.bankName, accountNo: b.accountNo, holder: b.holder })),
    preorder: preorder ? { status: preorder.status } : null,
    grobleUrl: o.method === "GROBLE" ? grobleUrl(o.id) : null,
  };
});

export const DELETE = route<{ oid: string }>(async (_req, { oid }) => {
  const u = await requireUser();
  await cancelOrder(oid, u.id);
  return { ok: true };
});
