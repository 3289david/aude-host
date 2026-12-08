import { z } from "zod";
import { requestTaxDoc } from "@aude/core/taxDocs";
import { route, requireUser, body, rateLimit } from "@/lib/http";

const S = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("CASH_RECEIPT"), purpose: z.enum(["INCOME", "EXPENSE"]), identity: z.string().min(9).max(20) }),
  z.object({
    kind: z.literal("TAX_INVOICE"), bizNo: z.string().min(10).max(14), company: z.string().min(1).max(60), ceo: z.string().min(1).max(30),
    address: z.string().max(120).optional(), bizType: z.string().max(40).optional(), bizItem: z.string().max(40).optional(), email: z.string().max(120),
  }),
]);

/** 현금영수증 · 세금계산서 신청 */
export const POST = route<{ oid: string }>(async (req, { oid }) => {
  const u = await requireUser();
  await rateLimit(`taxdoc:${u.id}`, 10, 3600);
  const d = await requestTaxDoc(u.id, oid, await body(req, S));
  return { id: d.id, status: d.status };
});
