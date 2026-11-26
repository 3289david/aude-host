import { route, apiTokenUser, requireServer, forbidden } from "@/lib/http";
import { ops } from "@aude/core/serverOps";

export const GET = route<{ sid: string }>(async (req, { sid }) => {
  const { user, token } = await apiTokenUser(req, "servers:read");
  if (token.serverId && token.serverId !== sid) throw forbidden();
  const a = await requireServer(sid, "view", user);
  const res = await ops.resources(a.server).catch(() => null);
  return { data: { id: a.server.id, name: a.server.name, status: a.server.status, category: a.server.category, expiresAt: a.server.expiresAt, resources: res } };
});
