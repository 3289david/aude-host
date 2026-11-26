import { db, t, eq, and } from "@aude/db";
import { rollbackDeployment } from "@aude/core/github";
import { route, requireServer, notFound } from "@/lib/http";

type P = { id: string; did: string };

export const GET = route<P>(async (_req, { id, did }) => {
  await requireServer(id, "deploy");
  const d = await db.query.deployments.findFirst({ where: and(eq(t.deployments.id, did), eq(t.deployments.serverId, id)) });
  if (!d) throw notFound();
  return d;
});

/** 롤백 */
export const POST = route<P>(async (_req, { id, did }) => {
  const a = await requireServer(id, "deploy");
  const d = await db.query.deployments.findFirst({ where: and(eq(t.deployments.id, did), eq(t.deployments.serverId, id)) });
  if (!d) throw notFound();
  await rollbackDeployment(did, a.user.id);
  return { ok: true };
});
