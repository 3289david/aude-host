import { z } from "zod";
import { acceptInvite } from "@aude/core/workspaces";
import { route, requireUser, body, bad, rateLimit } from "@/lib/http";

/** 초대 수락 */
export const POST = route(async (req) => {
  const u = await requireUser();
  await rateLimit(`ws-join:${u.id}`, 20, 3600);
  const b = await body(req, z.object({ token: z.string().min(10).max(200) }));
  try { return { workspaceId: await acceptInvite(b.token, u) }; } catch (e) { throw bad(e instanceof Error ? e.message : "실패했어요."); }
});
