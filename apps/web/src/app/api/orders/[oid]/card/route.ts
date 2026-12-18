import { z } from "zod";
import { confirmCard } from "@aude/core/cardPay";
import { route, requireUser, body, rateLimit } from "@/lib/http";

/** 카드 결제창에서 돌아오면 승인한다 */
export const POST = route<{ oid: string }>(async (req, { oid }) => {
  const u = await requireUser();
  await rateLimit(`card:${u.id}`, 20, 600);
  const b = await body(req, z.object({ paymentKey: z.string().min(1).max(200), amount: z.number().int().positive() }));
  const o = await confirmCard({ userId: u.id, orderId: oid, paymentKey: b.paymentKey, amount: b.amount });
  return { status: o.status };
});
