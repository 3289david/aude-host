import { z } from "zod";
import { addPoolMember } from "@aude/core/pools";
import { route, requireVerifiedUser, body, bad, rateLimit } from "@/lib/http";

/** 사양 공유: 이메일로 사람 추가 (소유자만) */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const u = await requireVerifiedUser();
  await rateLimit(`pool-share:${u.id}`, 30, 3600);
  const b = await body(req, z.object({ email: z.string().email().max(200) }));
  try { return await addPoolMember(u.id, id, b.email); } catch (e) { throw bad(e instanceof Error ? e.message : "추가하지 못했어요."); }
});
