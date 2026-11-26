import { ops } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { route, requireServer } from "@/lib/http";

export const POST = route<{ id: string }>(async (_req, { id }) => {
  const a = await requireServer(id, "danger");
  await ops.reinstall(a.server);
  await logActivity({ serverId: id, userId: a.user.id, action: "server.reinstall" });
  return { ok: true };
});
