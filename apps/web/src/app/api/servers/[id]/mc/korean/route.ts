import { koreanPatch } from "@aude/core/mcExtras";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, bad } from "@/lib/http";

/** 전면 한국어 패치 */
export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "settings");
  try {
    const done = await koreanPatch(a.server);
    await logActivity({ serverId: id, userId: a.user.id, action: "mc.korean", meta: { done } });
    return { done };
  } catch (e) { throw bad(e instanceof Error ? e.message : String(e)); }
});
