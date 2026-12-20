import { db, t, eq, and, ne } from "@aude/db";
import { route, apiTokenUser } from "@/lib/http";

export const GET = route(async (req) => {
  const { user, token } = await apiTokenUser(req, "servers:read");
  const rows = await db.select().from(t.servers).where(and(token.workspaceId ? eq(t.servers.workspaceId, token.workspaceId) : eq(t.servers.ownerId, user.id), ne(t.servers.status, "DELETED")));
  return { data: rows.filter((s) => !token.serverId || s.id === token.serverId).map((s) => ({ id: s.id, name: s.name, status: s.status, category: s.category, expiresAt: s.expiresAt })) };
});
