import { db, t, eq, desc } from "@aude/db";
import { docNo, itemName, splitVat } from "@aude/core/taxDocs";
import { route, requireAdminArea } from "@/lib/http";

/** 현금영수증 · 세금계산서 신청 (발행 대기 먼저) */
export const GET = route(async (req) => {
  await requireAdminArea("billing");
  const status = (req.nextUrl.searchParams.get("status") ?? "REQUESTED") as "REQUESTED" | "ISSUED" | "REJECTED";
  const rows = await db.select({ d: t.taxDocs, o: t.orders, email: t.users.email, name: t.users.name })
    .from(t.taxDocs).innerJoin(t.orders, eq(t.orders.id, t.taxDocs.orderId)).innerJoin(t.users, eq(t.users.id, t.taxDocs.userId))
    .where(eq(t.taxDocs.status, status)).orderBy(desc(t.taxDocs.createdAt)).limit(200);
  return rows.map(({ d, o, email, name }) => ({
    id: d.id, kind: d.kind, status: d.status, info: d.info, approvalNo: d.approvalNo, note: d.note, createdAt: d.createdAt, issuedAt: d.issuedAt,
    orderId: o.id, docNo: docNo(o), item: itemName(o), amountKrw: o.amountKrw, ...splitVat(o.amountKrw), paidAt: o.paidAt, email, name,
  }));
});
