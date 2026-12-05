import { z } from "zod";
import { setReviewHidden } from "@aude/core/reviews";
import { route, requireAdmin, body } from "@/lib/http";

/** 관리자: 후기 숨기기 · 다시 보이기 */
export const PATCH = route<{ rid: string }>(async (req, { rid }) => {
  await requireAdmin();
  const b = await body(req, z.object({ hidden: z.boolean() }));
  await setReviewHidden(rid, b.hidden);
  return { ok: true };
});
