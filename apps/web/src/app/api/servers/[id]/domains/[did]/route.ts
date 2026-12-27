import { z } from "zod";
import { db, t, eq, and } from "@aude/db";
import { refreshCustomDomain, removeDomain, renameSubdomain } from "@aude/core/domains";
import { route, requireServer, notFound, body } from "@/lib/http";

type P = { id: string; did: string };

async function own(id: string, did: string) {
  const d = await db.query.domains.findFirst({ where: and(eq(t.domains.id, did), eq(t.domains.serverId, id)) });
  if (!d) throw notFound();
  return d;
}

/** SSL/검증 상태 새로고침 */
export const POST = route<P>(async (_req, { id, did }) => {
  await requireServer(id, "network");
  await own(id, did);
  return refreshCustomDomain(did);
});

/** 주소 이름 바꾸기 (name.mine.pub → new.mine.pub) */
export const PATCH = route<P>(async (req, { id, did }) => {
  const a = await requireServer(id, "network");
  await own(id, did);
  const b = await body(req, z.object({ name: z.string().min(1).max(63) }));
  return { domain: await renameSubdomain(a.server, did, b.name, a.user.id) };
});

export const DELETE = route<P>(async (_req, { id, did }) => {
  const a = await requireServer(id, "network");
  await own(id, did);
  await removeDomain(did, a.user.id);
  return { ok: true };
});
