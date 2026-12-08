import { z } from "zod";
import { issueTaxDoc, rejectTaxDoc } from "@aude/core/taxDocs";
import { route, requireAdminArea, body } from "@/lib/http";

const S = z.discriminatedUnion("action", [
  z.object({ action: z.literal("issue"), approvalNo: z.string().min(1).max(60) }),
  z.object({ action: z.literal("reject"), note: z.string().max(300) }),
]);

/** 홈택스에서 발행한 승인번호 넣기 / 반려 → 손님에게 메일 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  await requireAdminArea("billing");
  const b = await body(req, S);
  const d = b.action === "issue" ? await issueTaxDoc(id, b.approvalNo) : await rejectTaxDoc(id, b.note);
  return { id: d.id, status: d.status };
});
