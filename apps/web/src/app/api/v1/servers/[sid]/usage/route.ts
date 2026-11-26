import { db, t, eq, and, gte, asc } from "@aude/db";
import { route, apiTokenUser, requireServer, forbidden } from "@/lib/http";

export const GET = route<{ sid: string }>(async (req, { sid }) => {
  const { user, token } = await apiTokenUser(req, "usage:read");
  if (token.serverId && token.serverId !== sid) throw forbidden();
  await requireServer(sid, "view", user);
  const since = new Date(Date.now() - 24 * 3600_000);
  const samples = await db.select({ cpu: t.resourceSamples.cpu, memoryMb: t.resourceSamples.memoryMb, diskMb: t.resourceSamples.diskMb, at: t.resourceSamples.createdAt })
    .from(t.resourceSamples).where(and(eq(t.resourceSamples.serverId, sid), gte(t.resourceSamples.createdAt, since))).orderBy(asc(t.resourceSamples.createdAt));
  return { data: samples };
});
