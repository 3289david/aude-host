import { z } from "zod";
import { ops } from "@aude/core/serverOps";
import { logActivity } from "@aude/core/activity";
import { audit } from "@aude/core/workspaces";
import { route, apiTokenUser, requireServer, body, tokenCovers } from "@/lib/http";

export const POST = route<{ sid: string }>(async (req, { sid }) => {
  const { user, token } = await apiTokenUser(req, "servers:power");
  const a = await requireServer(sid, "power", user);
  tokenCovers(token, a.server);
  const { signal } = await body(req, z.object({ signal: z.enum(["start", "stop", "restart", "kill"]) }));
  await ops.power(a.server, signal);
  await logActivity({ serverId: sid, userId: user.id, action: `power.${signal}`, meta: { via: "api" } });
  if (token.workspaceId) await audit(token.workspaceId, null, "server.power_api", { target: sid, meta: { name: a.server.name, signal, token: token.name } });
  return { ok: true };
});
