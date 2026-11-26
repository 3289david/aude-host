import { db, t, eq, desc, ilike, or, and, type SQL } from "@aude/db";
import { route, requireAdminArea } from "@/lib/http";

export const GET = route(async (req) => {
  await requireAdminArea("servers");
  const q = req.nextUrl.searchParams.get("q");
  const status = req.nextUrl.searchParams.get("status");
  const conds: SQL[] = [];
  if (q) conds.push(or(ilike(t.servers.name, `%${q}%`), ilike(t.users.email, `%${q}%`), eq(t.servers.id, q), eq(t.servers.pteroIdentifier, q))!);
  if (status) conds.push(eq(t.servers.status, status as "ACTIVE"));
  return db.select({ id: t.servers.id, name: t.servers.name, status: t.servers.status, category: t.servers.category, backend: t.servers.backend, expiresAt: t.servers.expiresAt, owner: t.users.email, plan: t.plans.name, node: t.nodes.name })
    .from(t.servers).innerJoin(t.users, eq(t.users.id, t.servers.ownerId)).innerJoin(t.plans, eq(t.plans.id, t.servers.planId)).leftJoin(t.nodes, eq(t.nodes.id, t.servers.nodeId))
    .where(conds.length ? and(...conds) : undefined).orderBy(desc(t.servers.createdAt)).limit(300);
});
