import { db, t, eq, and } from "@aude/db";
import { eligibility, sendStatement } from "@aude/core/taxDocs";
import { route, requireUser, rateLimit, notFound, bad } from "@/lib/http";

/** 거래명세서를 내 메일로 다시 보내기 */
export const POST = route<{ oid: string }>(async (_req, { oid }) => {
  const u = await requireUser();
  await rateLimit(`statement:${u.id}`, 5, 3600);
  const o = await db.query.orders.findFirst({ where: and(eq(t.orders.id, oid), eq(t.orders.userId, u.id)) });
  if (!o) throw notFound();
  if (!eligibility(o).statement) throw bad("결제가 끝난 주문만 거래명세서를 받을 수 있어요.");
  await sendStatement(o.id, u.email);
  return { ok: true, to: u.email };
});
