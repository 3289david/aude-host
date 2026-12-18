import { db, t, eq, and } from "@aude/db";
import { cancelOrder } from "@aude/core/billing";
import { cardClientKey, cardOrderName } from "@aude/core/cardPay";
import { eligibility, docNo, lastInvoiceInfo } from "@aude/core/taxDocs";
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
    card: o.method === "CARD" && o.status === "PENDING" ? { clientKey: cardClientKey(), customerKey: u.id, orderName: cardOrderName(o.type), email: u.email, name: u.name } : null,
    // 증빙: 거래명세서 · 현금영수증 · 세금계산서
    docs: await docsOf(o, u.id),
  };
});

async function docsOf(o: typeof t.orders.$inferSelect, userId: string) {
  const el = eligibility(o);
  if (!el.statement) return null;
  const tax = await db.query.taxDocs.findFirst({ where: eq(t.taxDocs.orderId, o.id) });
  return {
    no: docNo(o), canTax: el.tax, reason: el.reason,
    tax: tax ? { kind: tax.kind, status: tax.status, approvalNo: tax.approvalNo, note: tax.note, issuedAt: tax.issuedAt, info: tax.info } : null,
    lastInvoice: el.tax && !tax ? await lastInvoiceInfo(userId) : null,
  };
}

export const DELETE = route<{ oid: string }>(async (_req, { oid }) => {
  const u = await requireUser();
  await cancelOrder(oid, u.id);
  return { ok: true };
});
