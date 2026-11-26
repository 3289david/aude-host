import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { route, requireServer, body, forbidden } from "@/lib/http";

export const POST = route<{ id: string }>(async (req, { id }) => {
  const a = await requireServer(id, "power");
  const { action } = await body(req, z.object({ action: z.enum(["start", "stop", "restart", "kill"]) }));
  if (a.server.maintenance && action === "start" && a.role !== "OWNER" && a.role !== "ADMIN") throw forbidden("유지보수 모드입니다.");
  await ops.power(a.server, action);
  await logActivity({ serverId: id, userId: a.user.id, action: `power.${action}` });
  return { ok: true };
});
