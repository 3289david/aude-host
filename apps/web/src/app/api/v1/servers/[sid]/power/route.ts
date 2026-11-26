import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { route, apiTokenUser, requireServer, body, forbidden } from "@/lib/http";

export const POST = route<{ sid: string }>(async (req, { sid }) => {
  const { user, token } = await apiTokenUser(req, "servers:power");
  if (token.serverId && token.serverId !== sid) throw forbidden();
  const a = await requireServer(sid, "power", user);
  const { signal } = await body(req, z.object({ signal: z.enum(["start", "stop", "restart", "kill"]) }));
  await ops.power(a.server, signal);
  await logActivity({ serverId: sid, userId: user.id, action: `power.${signal}`, meta: { via: "api" } });
  return { ok: true };
});
