import { z } from "zod";
import { installModrinthVersion } from "@aude/core/minecraft";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body } from "@/lib/http";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "plugins");
  const { versionId } = await body(req, z.object({ versionId: z.string().min(4).max(20) }));
  const r = await installModrinthVersion(a.server, versionId);
  await logActivity({ serverId: id, userId: a.user.id, action: "plugin.install", meta: r });
  return r;
});
