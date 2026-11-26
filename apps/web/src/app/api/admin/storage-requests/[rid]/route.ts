import { z } from "zod";
import { decideStorage } from "@aude/core/pools";
import { route, requireAdminArea, body, bad } from "@/lib/http";

/** 저장공간 신청 승인/거절 */
export const POST = route<{ rid: string }>(async (req, { rid }) => {
  const u = await requireAdminArea("servers");
  const b = await body(req, z.object({ approve: z.boolean() }));
  try { await decideStorage(u.id, rid, b.approve); } catch (e) { throw bad(e instanceof Error ? e.message : "처리하지 못했어요."); }
  return { ok: true };
});
