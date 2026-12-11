import { z } from "zod";
import { setAutoRenew } from "@aude/core/autoRenew";
import { route, requireUser, body, bad } from "@/lib/http";

/** 포인트로 자동 연장 켜기 · 끄기 */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireUser();
  const b = await body(req, z.object({ on: z.boolean() }));
  try { return await setAutoRenew(u.id, id, b.on); } catch (e) { throw bad(e instanceof Error ? e.message : "바꾸지 못했어요."); }
});
