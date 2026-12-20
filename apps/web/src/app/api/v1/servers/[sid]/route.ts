import { route, apiTokenUser, requireServer, tokenCovers } from "@/lib/http";
import { ops } from "@aude/core/serverOps";

export const GET = route<{ sid: string }>(async (req, { sid }) => {
  const { user, token } = await apiTokenUser(req, "servers:read");
  const a = await requireServer(sid, "view", user);
  tokenCovers(token, a.server);
  const res = await ops.resources(a.server).catch(() => null);
  return { data: { id: a.server.id, name: a.server.name, status: a.server.status, category: a.server.category, expiresAt: a.server.expiresAt, resources: res } };
});
