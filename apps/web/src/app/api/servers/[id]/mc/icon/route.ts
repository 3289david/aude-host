import { z } from "zod";
import { makeServerIcon } from "@aude/core/mcExtras";
import { assertAiQuota, recordAiUse } from "@aude/core/ai";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, rateLimit, bad } from "@/lib/http";

/** AI 서버 아이콘: 설명 → 64×64 server-icon.png */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "files.write");
  await rateLimit(`icon:${a.user.id}`, 10, 3600);
  await assertAiQuota(a.user.id);
  const b = await body(req, z.object({ description: z.string().min(2).max(300) }));
  try {
    const png = await makeServerIcon(a.server, b.description);
    await recordAiUse(a.user.id, id, 20);
    await logActivity({ serverId: id, userId: a.user.id, action: "mc.icon" });
    return { image: `data:image/png;base64,${png.toString("base64")}` };
  } catch (e) { throw bad(e instanceof Error ? e.message : String(e)); }
});
