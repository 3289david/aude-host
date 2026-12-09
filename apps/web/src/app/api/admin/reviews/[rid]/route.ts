import { z } from "zod";
import { setReview } from "@aude/core/reviews";
import { route, requireAdminArea, body } from "@/lib/http";

/** 관리자: 후기 공개 · 숨기기 · 고객 사례로 올리기 */
export const PATCH = route<{ rid: string }>(async (req, { rid }) => {
  await requireAdminArea("content");
  const b = await body(req, z.object({ approved: z.boolean().optional(), hidden: z.boolean().optional(), featured: z.boolean().optional() }));
  await setReview(rid, b);
  return { ok: true };
});
