import { z } from "zod";
import { db, t, eq, desc, ilike, or, and, inArray, ne, type SQL } from "@aude/db";
import { ops } from "@aude/core/serverOps";
import { extendServer } from "@aude/core/provisioning";
import { extendPool } from "@aude/core/pools";
import { logActivity } from "@aude/core/activity";
import { route, requireAdminArea, body, rateLimit } from "@/lib/http";

export const maxDuration = 300;

export const GET = route(async (req) => {
  await requireAdminArea("servers");
  const p = req.nextUrl.searchParams, q = p.get("q"), status = p.get("status"), node = p.get("node"), category = p.get("category");
  const conds: SQL[] = [];
  if (q) conds.push(or(ilike(t.servers.name, `%${q}%`), ilike(t.users.email, `%${q}%`), eq(t.servers.id, q), eq(t.servers.pteroIdentifier, q))!);
  if (status) conds.push(eq(t.servers.status, status as "ACTIVE"));
  if (node) conds.push(eq(t.servers.nodeId, node));
  if (category) conds.push(eq(t.servers.category, category as "MINECRAFT"));
  return db.select({ id: t.servers.id, name: t.servers.name, status: t.servers.status, category: t.servers.category, backend: t.servers.backend, expiresAt: t.servers.expiresAt, owner: t.users.email, plan: t.plans.name, node: t.nodes.name })
    .from(t.servers).innerJoin(t.users, eq(t.users.id, t.servers.ownerId)).innerJoin(t.plans, eq(t.plans.id, t.servers.planId)).leftJoin(t.nodes, eq(t.nodes.id, t.servers.nodeId))
    .where(conds.length ? and(...conds) : undefined).orderBy(desc(t.servers.createdAt)).limit(300);
});

const ids = z.array(z.string().max(60)).min(1).max(300);
/** 고른 서버를 한꺼번에: 전원 · 기간 연장. 하나가 실패해도 나머지는 계속한다 */
export const POST = route(async (req) => {
  const u = await requireAdminArea("servers");
  const b = await body(req, z.discriminatedUnion("action", [
    z.object({ action: z.literal("power"), ids, signal: z.enum(["start", "stop", "restart"]) }),
    z.object({ action: z.literal("extend"), ids, days: z.number().int().min(1).max(365), reason: z.string().trim().min(2).max(200) }),
  ]));
  await rateLimit(`admin-bulk:${u.id}`, 20, 600);
  const list = await db.select().from(t.servers).where(and(inArray(t.servers.id, b.ids), ne(t.servers.status, "DELETED")));
  const failed: string[] = [];
  let done = 0;
  // 한 사양을 나눠 쓰는 서버는 만료일이 같아야 해서 사양째로 한 번만 연장한다
  const pools = new Map<string, typeof list>(), jobs: { names: string[]; run: () => Promise<unknown> }[] = [];
  for (const s of list) {
    if (b.action === "power") jobs.push({ names: [s.name], run: () => { if (s.status !== "ACTIVE") throw new Error("사용 중이 아닌 서버"); return ops.power(s, b.signal); } });
    else if (s.poolId) pools.set(s.poolId, [...(pools.get(s.poolId) ?? []), s]);
    else jobs.push({ names: [s.name], run: () => extendServer(s.id, b.days, u.id, `admin: ${b.reason}`) });
  }
  if (b.action === "extend") for (const [pid, ss] of pools) jobs.push({ names: ss.map((s) => s.name), run: () => extendPool(pid, b.days, u.id, `admin: ${b.reason}`) });
  const work = async () => { for (let j = jobs.shift(); j; j = jobs.shift()) { try { await j.run(); done += j.names.length; } catch (e) { failed.push(...j.names); console.warn("[admin] 한꺼번에", j.names, e instanceof Error ? e.message : e); } } };
  await Promise.all(Array.from({ length: 5 }, work));
  await logActivity({ userId: u.id, action: `admin.bulk.${b.action}`, meta: { ...b, ids: b.ids.length, done, failed: failed.length } });
  return { done, failed };
});
